/* Shared Supabase browser client for authentication and per-user study progress. */
(() => {
  'use strict';
  const cfg = window.STUDY_GUIDE_SUPABASE;
  if (!cfg || !window.supabase?.createClient) {
    console.error('Study Guide: Supabase client configuration is missing.');
    window.studyGuideAuthReady = Promise.resolve(null);
    return;
  }

  const client = window.supabase.createClient(cfg.url, cfg.publishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'implicit'
    }
  });

  window.studyGuideSupabase = client;

  let activeUserId = null;
  let isHydrating = false;
  const admissionsKeys = ['compare', 'scores', 'career_result', 'plan', 'last_mock'];
  const readAdmissionsLocal = () => {
    const value = {};
    for (const key of admissionsKeys) {
      try {
        const raw = localStorage.getItem('nav_admissions_' + key);
        if (raw !== null) value[key] = JSON.parse(raw);
      } catch {}
    }
    return value;
  };
  const writeAdmissionsLocal = value => {
    for (const key of admissionsKeys) {
      try {
        if (Object.prototype.hasOwnProperty.call(value || {}, key)) {
          localStorage.setItem('nav_admissions_' + key, JSON.stringify(value[key]));
        } else {
          localStorage.removeItem('nav_admissions_' + key);
        }
      } catch {}
    }
  };
  const clearAdmissionsLocal = () => {
    try {
      for (const key of admissionsKeys) localStorage.removeItem('nav_admissions_' + key);
      localStorage.removeItem('nav_admissions_owner');
    } catch {}
  };
  const syncState = async (session) => {
    const user = session?.user;
    if (!user) {
      const hadActiveUser = Boolean(activeUserId);
      const progressOwner = localStorage.getItem('nav_progress_owner');
      const hadAccountProgress = hadActiveUser || Boolean(progressOwner);
      activeUserId = null;
      isHydrating = true;
      // Anonymous visitors keep device-local progress. Clear it only when the
      // cache is known to belong to a signed-in account.
      if (hadAccountProgress) {
        localStorage.removeItem('nav_scores');
        localStorage.removeItem('nav_done');
        localStorage.removeItem('nav_progress_owner');
      }
      // Keep guest workspace data on an anonymous visit, but clear any data
      // previously associated with a signed-in account.
      if (hadActiveUser || localStorage.getItem('nav_admissions_owner')) clearAdmissionsLocal();
      isHydrating = false;
      window.dispatchEvent(new CustomEvent('study-guide-auth-state', { detail: { user: null } }));
      return null;
    }

    if (activeUserId === user.id) return user;
    activeUserId = user.id;

    // Prevent one signed-in user from inheriting another user's cached progress
    // when accounts are switched in the same browser.
    const storedOwner = localStorage.getItem('nav_progress_owner');
    if (storedOwner && storedOwner !== user.id) {
      localStorage.removeItem('nav_scores');
      localStorage.removeItem('nav_done');
    }
    const admissionsOwner = localStorage.getItem('nav_admissions_owner');
    if (admissionsOwner && admissionsOwner !== user.id) clearAdmissionsLocal();
    localStorage.setItem('nav_progress_owner', user.id);

    const { data, error } = await client
      .from('study_profiles')
      .select('exam_scores, exam_progress, admissions_data')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error) {
      console.warn('Study Guide profile state could not be synchronized:', error.message);
    } else {
      isHydrating = true;
      if (data) {
        localStorage.setItem('nav_scores', JSON.stringify(data.exam_scores || {}));
        localStorage.setItem('nav_done', JSON.stringify(data.exam_progress || {}));
      }
      const remoteAdmissions = data?.admissions_data && typeof data.admissions_data === 'object'
        && !Array.isArray(data.admissions_data) ? data.admissions_data : {};
      if (Object.keys(remoteAdmissions).length) {
        writeAdmissionsLocal(remoteAdmissions);
      } else {
        const localAdmissions = readAdmissionsLocal();
        if (Object.keys(localAdmissions).length) {
          const { error: saveError } = await client
            .from('study_profiles')
            .upsert({ user_id: user.id, admissions_data: localAdmissions, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
          if (saveError) console.warn('Study Guide admissions workspace could not be migrated to the cloud:', saveError.message);
        }
      }
      localStorage.setItem('nav_admissions_owner', user.id);
      isHydrating = false;
    }

    window.dispatchEvent(new CustomEvent('study-guide-auth-state', { detail: { user } }));
    return user;
  };

  let authQueue = Promise.resolve(null);
  const queueSync = (session) => {
    authQueue = authQueue.then(() => syncState(session)).catch((error) => {
      console.warn('Study Guide session synchronization failed:', error);
      return null;
    });
    return authQueue;
  };

  client.auth.onAuthStateChange((_event, session) => {
    // Defer database work until after Supabase finishes its auth callback.
    setTimeout(() => { void queueSync(session); }, 0);
  });

  window.studyGuideAuthReady = client.auth.getSession()
    .then(async ({ data, error }) => {
      if (error) throw error;
      await queueSync(data.session);
      return data.session;
    })
    .catch((error) => {
      console.warn('Study Guide could not restore the saved session:', error);
      return null;
    });

  window.studyGuidePersist = async (key, value) => {
    const column = key === 'scores' ? 'exam_scores'
      : key === 'done' ? 'exam_progress'
      : key === 'admissions' ? 'admissions_data' : null;
    if (!column || !activeUserId || isHydrating) return;
    const payload = { [column]: value, updated_at: new Date().toISOString() };
    const request = key === 'admissions'
      ? client.from('study_profiles').upsert({ user_id: activeUserId, ...payload }, { onConflict: 'user_id' })
      : client.from('study_profiles').update(payload).eq('user_id', activeUserId);
    const { error } = await request;
    if (error) console.warn('Study Guide cloud progress was not saved:', error.message);
  };

  // Privacy-conscious site analytics: page views and explicit UI clicks only.
  // Never collect IP addresses, form values, passwords, or query-string data.
  const visitorKey = 'study_guide_visitor_id';
  const getVisitorId = () => {
    try { let id=localStorage.getItem(visitorKey); if(!id){id=crypto.randomUUID();localStorage.setItem(visitorKey,id);} return id; }
    catch { return crypto.randomUUID(); }
  };
  const recordAnalytics = async (eventName,label='') => {
    if(location.pathname.endsWith('/admin.html')) return;
    try {
      const {data:{session}}=await client.auth.getSession();
      await client.from('site_analytics_events').insert({
        visitor_id:getVisitorId(), user_id:session?.user?.id||null,
        event_name:eventName, page:(document.body?.dataset.page||location.pathname.split('/').pop()||'home').slice(0,120),
        label:String(label||'').replace(/\s+/g,' ').trim().slice(0,160)
      });
    } catch(error) { console.debug('Analytics event was not recorded:',error?.message||error); }
  };
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',()=>void recordAnalytics('page_view'),{once:true});
  else void recordAnalytics('page_view');
  document.addEventListener('click',(event)=>{
    const target=event.target?.closest?.('a,button,[role="button"]');
    if(!target||target.disabled) return;
    const label=target.getAttribute('aria-label')||target.innerText||target.textContent||target.getAttribute('href')||'';
    if(label.trim()) void recordAnalytics('click',label);
  },{capture:true});

})();
