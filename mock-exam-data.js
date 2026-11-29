/* Build a separate OGE practice bank from the site's OGE-specific curriculum. */
(() => {
  'use strict';
  const curriculum = typeof OGE_CURRICULUM !== 'undefined' ? OGE_CURRICULUM : {};
  const bank = {};
  for (const [subject, data] of Object.entries(curriculum)) {
    const questions = (Array.isArray(data.topics) ? data.topics : [])
      .filter(topic => typeof topic.q === 'string' && Array.isArray(topic.options) &&
        topic.options.length >= 2 && Number.isInteger(topic.answer) &&
        topic.answer >= 0 && topic.answer < topic.options.length)
      .map(topic => ({
        q: topic.q,
        a: topic.options.slice(),
        c: topic.answer,
        e: typeof topic.explanation === 'string' ? topic.explanation : ''
      }));
    if (questions.length) bank[subject] = questions;
  }
  if (typeof window !== 'undefined') window.OGE_MOCK_BANK = bank;
})();
