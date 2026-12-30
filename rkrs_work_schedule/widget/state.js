// CRM IDs are stable across both integrations. Never serialize browser indexes or dashboard data.
function screenState(data) {
  const config = structuredClone(data.config);
  const people = {};
  for (const p of config.people || []) {
    people[p.amoUserId] = { ...p, id: p.amoUserId, exceptions: p.exceptions || {} };
  }
  return {
    date: data.date,
    time: data.time,
    timezone: data.timezone,
    people,
    templates: config.templates || [],
    preferences: { view: 'month', compact: false, ...config.preferences },
    installed: !!config.installed,
  };
}

function configuration(s) {
  const { view, compact } = s.preferences;
  const people = Object.values(s.people).map(
    ({
      amoUserId,
      name,
      role,
      position,
      phone,
      calendar,
      fired,
      template,
      personal,
      exceptions,
    }) => ({
      amoUserId,
      name,
      role,
      position,
      phone,
      calendar,
      fired,
      template,
      personal,
      exceptions,
    }),
  );
  return { people, templates: s.templates, preferences: { view, compact }, installed: s.installed };
}
