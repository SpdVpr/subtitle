// Aggregate only. A flow is one open form/file, not a person. Anonymous visitor
// hashes rotate at Prague midnight, so cross-page counts are visitor-days.
const minute = 60_000
const counts = values => {
  const buckets = new Map()
  for (const value of values) buckets.set(value, (buckets.get(value) || 0) + 1)
  return Object.fromEntries([...buckets].sort((a,b) => b[1] - a[1]))
}
function duration(values) {
  const times = values.filter(Number.isFinite).sort((a,b) => a - b)
  const percentile = q => times.length ? times[Math.ceil(times.length * q) - 1] / 1000 : null
  return { n: times.length, p50_sec: percentile(.5), p90_sec: percentile(.9) }
}
function byFlow(rows, end) {
  const attempts = new Map()
  for (const e of rows) {
    if (!e.props.flow || !Number.isInteger(e.props.seq)) continue
    const key = e.visitor + '/' + e.props.flow
    if (!attempts.has(key)) attempts.set(key, new Map())
    attempts.get(key).set(e.props.seq, e)
  }
  const flows = [...attempts.values()].map(m => [...m.values()].sort((a,b) => a.props.seq - b.props.seq))
    .filter(flow => flow.some(e => e.type === 'translator_open'))
  const find = (flow, types) => flow.find(e => types.includes(e.type))
  const total = (...types) => flows.filter(f => find(f, types)).length
  const people = type => new Set(flows.filter(f => find(f,[type])).map(f => f[0].visitor)).size
  const delays = (...types) => duration(flows.map(f => find(f, types)?.props.ready_ms))
  const changed = (a,b) => flows.filter(f => f.some(e => e.type === 'quality_change' && e.props.model === a && e.props.next === b)).length
  const decided = ['signup_click','signin_click','verify_click','translation_start','batch_start']
  const openEnds = flows.filter(f => !find(f, decided)).map(f => f.at(-1))
  const exits = openEnds.filter(e => e.type === 'translator_exit')
  // A backgrounded tab might come back. Never add those estimates to confirmed exits.
  const paused = openEnds.filter(e => e.type === 'translator_pause' && end-e.at >= 30*minute)
  const leftAfterLanguage = side => flows.filter(f => f.at(-1).type === 'translator_exit'
    && !find(f, decided) && f.some(e => e.type === 'language_open' && e.props.side === side)).length
  const selection = side => {
    const all = flows.flat().filter(e => e.props.side === side)
    return {
      opens: all.filter(e => e.type === 'language_open').length,
      picked: all.filter(e => e.type === 'language_pick').length,
      dismissed: all.filter(e => e.type === 'language_dismiss').length,
      no_match_on_close: all.filter(e => e.type === 'language_dismiss' && e.props.empty).length,
      change: all.filter(e => e.type === 'language_pick' && e.props.changed).length,
      exited_before_action: leftAfterLanguage(side),
    }
  }
  return {
    attempts: flows.length, prepared: total('file_ready','batch_ready'),
    ready_by_source: counts(flows.map(f=>find(f,['file_ready','batch_ready'])?.props.source).filter(Boolean)),
    signup: { views: total('signup_view'), clicks: total('signup_click'),
      viewers_daily: people('signup_view'), clickers_daily: people('signup_click'),
      viewed_then_clicked: flows.filter(f => {
        const view = find(f,['signup_view']), click = find(f,['signup_click'])
        return view && click && view.props.seq < click.props.seq
      }).length },
    login_clicks: total('signin_click'), verify_clicks: total('verify_click'), start_views: total('start_view'),
    standard_to_premium: changed('standard','premium'), premium_to_standard: changed('premium','standard'),
    starts: counts(flows.map(f => find(f,['translation_start','batch_start'])?.props.model).filter(Boolean)),
    done: total('translation_done','batch_file_done'), failed: total('translation_fail','batch_file_fail'),
    download_or_share: total('download','subtitle_share','batch_download'),
    source: selection('source'), target: selection('target'),
    seconds_from_open: {
      registration: duration(flows.map(f => find(f,['signup_click'])?.props.ms)),
      translation: duration(flows.map(f => find(f,['translation_start','batch_start'])?.props.ms)),
      exit: duration(exits.map(e => e.props.ms)),
    },
    seconds_since_ready: { registration: delays('signup_click'), login: delays('signin_click'),
      translation: delays('translation_start','batch_start'), exit: duration(exits.map(e => e.props.ready_ms)) },
    exit_before_action: counts(exits.map(e=>e.props.step)),
    exits_by_step: counts(flows.filter(f => f.at(-1).type === 'translator_exit').map(f => f.at(-1).props.step)),
    signup_visible_no_click_exit: flows.filter(f => f.at(-1).type === 'translator_exit' && !find(f,decided) && find(f,['signup_view'])).length,
    offered_but_not_visible_exit: flows.filter(f => f.at(-1).type === 'translator_exit' && f.at(-1).props.step === 'register' && !find(f,[...decided,'signup_view'])).length,
    last_interaction_before_exit: counts(exits.map(e => e.props.last || 'none')),
    hidden_30m_without_return: counts(paused.map(e=>e.props.step)),
    removed_before_action: openEnds.filter(e=>e.type === 'file_removed').length,
  }
}

export function report(events, end = Date.now()) {
  const visitors = new Map()
  for (const e of events) {
    if (!visitors.has(e.visitor)) visitors.set(e.visitor, [])
    visitors.get(e.visitor).push(e)
  }
  const group = [...visitors.values()]
  const afterClick = names => group.filter(rows => rows.some(click =>
    click.type === 'signup_click' && rows.some(e => names.includes(e.type) &&
      e.at >= click.at && e.at - click.at <= 30*minute))).length
  const byType = type => events.filter(e => e.type === type)
  const devices = ['all','mobile','desktop','tablet']
  const segmented = mode => Object.fromEntries(devices.map(device => [device, byFlow(events.filter(e =>
    e.props.mode === mode && (device === 'all' || device === e.device)), end)]))
  return {
    single: segmented('single'), batch: segmented('batch'),
    after_registration_click_daily_30m: { interaction: afterClick(['signup_form_start']), submitted: afterClick(['signup_start']),
      registered: afterClick(['signup']), signed_in: afterClick(['login']), started: afterClick(['translation_start','batch_start']) },
    verification_returns:counts(events.filter(e=>e.type.startsWith('verify_')).map(e=>e.type+'/'+(e.props.reason||'ok'))),
    google_breakdown: counts(events.filter(e=>e.type==='google_login_error' || e.type==='google_record_error' ||
      (e.type==='signup_error' && e.props.method==='google')).map(e=>[e.type,e.props.phase||'legacy',e.props.reason].join('/'))),
    free_followup: Object.fromEntries(['continue_episode','continue_prices','continue_view','continue_browse','continue_ready','continue_search','continue_cost','continue_pack',
      'google_email_fallback','os_manual_open','os_manual_ready','os_manual_done'].map(type=>[type,byType(type).length])),
    registration_errors: counts(byType('signup_error').map(e => e.props.method + '/' + e.props.reason)),
    locale: Object.fromEntries(['locale_view','locale_accept','locale_dismiss','locale_select'].map(type =>
      [type, counts(byType(type).map(e => e.props.to))])),
    target_before_import: Object.fromEntries(['os_target_open','os_target_pick','os_target_dismiss'].map(type=>[type,byType(type).length])),
    recovery: Object.fromEntries(['recovery_start','recovery_done','recovery_failed','recovery_unconfirmed'].map(type=>[type,byType(type).length])),
    search_quality: Object.fromEntries(['en','ar','es'].map(lang=>{
      const searches = byType('search').filter(e=>e.props.source==='opensubtitles' && e.props.lang===lang && typeof e.props.displayed==='number')
      return [lang, { measured: searches.length, empty:searches.filter(e=>!e.props.displayed).length,
        onlyFuzzy:searches.filter(e=>e.props.displayed && !e.props.matched).length,
        rescuedByEpisode:searches.filter(e=>!e.props.results && e.props.displayed).length,
        offer:counts(byType('source_offer').filter(e=>e.props.to===lang).map(e=>e.props.status)) }]
    })),
    uploads_failed: counts(byType('upload_error').map(e=>e.props.reason)),
    quiz: { views: byType('quiz_view').length, answers: byType('quiz_answer').length, next: byType('quiz_next').length,
      clicks: counts(byType('quiz_click').map(e=>e.props.placement + '/' + e.props.destination)) },
    anime: { opened: byType('anime_open').length, searches: byType('search').filter(e=>e.props.source==='jimaku').length,
      downloads: byType('anime_download').length, imports: byType('source_import').filter(e=>e.props.from==='anime-search').length,
      prepared: byType('import_ready').filter(e=>e.props.from==='anime-search').length },
    checkout: { clicks: byType('pack_click').length, opened: byType('pack_selected').length,
      errors: byType('checkout_error').length, purchase_events: byType('purchase').length },
  }
}
