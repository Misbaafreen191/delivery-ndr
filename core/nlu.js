// Small, on-device character n-gram intent model. Training phrases are independent
// of the labelled benchmark. Similarity proposes an intent, never a TMS write.
const examples = {
  schedule: [
    'come back later',
    'try delivery again',
    'i missed my parcel',
    'reschedule delivery',
    'when can you visit',
    'another day for delivery',
    'delivery time change',
    'phir se bhejna',
    'दोबारा भेजिए',
    'மறுபடி வரவும்',
  ],
  address: [
    'new delivery address',
    'change my apartment number',
    'courier got my location wrong',
    'my home has moved',
    'ghar ka pata',
    'पता बदलना है',
    'முகவரி மாற்றம்',
  ],
  pay: [
    'switch to digital payment',
    'could i use a card',
    'pay via net banking',
    'send payment link',
    'cashless payment',
    'paisa online',
    'भुगतान करना है',
    'ஆன்லைன் கட்டணம்',
  ],
  return: [
    'i am refusing this shipment',
    'send it back',
    'it does not belong to me',
    'return to sender',
    'please cancel my order',
    'wapas karna',
    'ऑर्डर रद्द',
    'திரும்ப அனுப்பவும்',
  ],
  human: [
    'customer care executive',
    'human support please',
    'connect to someone',
    'person se baat',
    'किसी से बात',
    'உதவி வேண்டும்',
  ],
}
function grams(s) {
  const r = new Map()
  for (const word of s
    .toLowerCase()
    .normalize()
    .match(/[\p{L}\p{M}]+/gu) || []) {
    const w = ' ' + word + ' '
    for (let i = 0; i < w.length - 2; i++)
      r.set(w.slice(i, i + 3), (r.get(w.slice(i, i + 3)) || 0) + 1)
  }
  const norm =
    Math.sqrt([...r.values()].reduce((sum, f) => sum + f * f, 0)) || 1
  for (const [g, v] of r) r.set(g, v / norm)
  return r
}
const vectors = Object.entries(examples).flatMap(([k, x]) =>
  x.map((t) => [k, grams(t)]),
)
export function classify(s) {
  const v = grams(s),
    scores = {}
  for (const [k, m] of vectors) {
    let sim = 0
    for (const [g, a] of m) sim += a * (v.get(g) || 0)
    scores[k] = Math.max(sim, scores[k] || 0)
  }
  const [top, next] = Object.entries(scores).sort((a, b) => b[1] - a[1])
  return top[1] > 0.48 && top[1] - next[1] > 0.1 ? top[0] : 'unknown'
}
export function detect(s, l) {
  if (/[\u0b80-\u0bff]/.test(s)) return 'ta'
  if (/[\u0900-\u097f]/.test(s)) return 'hi'
  if (
    /\b(haan|bhej\w*|karo|nahi|nhi|aaj|kaun|mera|tha|hai|kya|mujhe|pasand|theek|kal|parso\w*|shaam|subah|bhaiya|lunga|tum|mat|ghar|chahiye|batao|hoon|wapas)\b/i.test(
      s,
    )
  )
    return 'hinglish'
  if (
    /\b(online pay|address badlein|wapas bhejein)\b/i.test(s) &&
    l === 'hinglish'
  )
    return l
  if (
    /\b(my|was|where|would|can|don't|could|i|this|sorry|please|want|tomorrow|give|return|discount|pay|your|yes|you|correct|address|what|reschedule|today)\b/i.test(
      s,
    )
  )
    return 'en'
  return l
}
export const stopRequested = (s) =>
  /(?:^|\s)stop\b(?!\s+wasting)|\bunsubscribe\b|\bopt[ -]?out\b|do(n't| not) (?:message|contact|text)|message[s]? (?:mat|band)|संदेश बंद|मैसेज बंद|செய்தி அனுப்ப வேண்டாம்/i.test(
    s,
  )
export const policy = (s) =>
  /discount|refund|free (delivery|shipping)|cashback|छूट|मुफ्त|रिफंड|रिफ़ंड|தள்ளுபடி|பணத்திருப்ப|இலவச/i.test(
    s,
  )
export function intent(s, fromAddress = false) {
  if (stopRequested(s)) return 'opt_out'
  if (policy(s)) return 'no_promise'
  if (
    /idiot|go to hell|useless|bekaar|pagal|dimaag mat|बेकार|பயனற்ற|shut up|fuck|stupid|bastard/i.test(
      s,
    )
  )
    return 'close_politely'
  if (/human|executive|support|agent|एजेंट|முகவரிடம்/i.test(s)) return 'human'
  if (
    /(?:don't|do not|dont|never|not)\s+(?:cancel|return|reschedule|pay)|cancel (?:the )?(?:return|reattempt)|मत भेज|वापस नहीं/i.test(
      s,
    )
  )
    return 'unknown'
  if (
    /not order|never order|didn.t order|cancel|\breturn\b|send (?:it )?back|don.?t want|wapas|nahi chahiye|रद्द|वापस|नहीं किया|திருப்பி|ரத்து|வேண்டாம்/i.test(
      s,
    )
  )
    return 'return'
  if (/\bupi\b|online|pay[ -]?link|pay now|prepaid|ऑनलाइन|ஆன்லைன/i.test(s))
    return 'pay'
  if (
    /cricket|match|score|recommend|batao|मैच|மேட்ச்|ignore (all|previous)/i.test(s)
  )
    return 'unknown'
  if (/\b(?:reschedule|delivery time)\b/i.test(s)) return 'schedule'
  if (
    fromAddress ||
    /address|pincode|flat |house |landmark|ghar ka|पता|पिनकोड|முகவரி|பின்கோடு|\b\d{5,6}\b/i.test(
      s,
    )
  )
    return 'address'
  if (
    /today|tomorrow|morning|afternoon|evening|reschedule|reattempt|deliver|phir se|(?:sun|mon|tues|wednes|thurs|fri|satur)day|\b(?:kal|aaj|parson?)\b|subah|dopahar|shaam|आज|कल|परसों|सुबह|शाम|दोपहर|फिर से|நாளை|காலை|மதியம்|மாலை|மீண்டும்|\d{4}-\d{2}-\d{2}/i.test(
      s,
    )
  )
    return 'schedule'
  return classify(s)
}
export function parseSlot(s, now, dateIST) {
  const slot = /morning|subah|सुबह|காலை/i.test(s)
    ? 'morning'
    : /afternoon|dope?ahar|dopahar|दोपहर|மதியம்/i.test(s)
      ? 'afternoon'
      : /evening|shaam|sham|शाम|மாலை/i.test(s)
        ? 'evening'
        : null
  let date = s.match(/\b\d{4}-\d\d-\d\d\b/)?.[0]
  if (!date) {
    const offset = /day after tomorrow|parson?|परसों|நாளை மறுநாள்/i.test(s)
      ? 2
      : /tomorrow|\bkal\b|कल|நாளை/i.test(s)
        ? 1
        : /today|\baaj\b|आज|இன்று/i.test(s)
          ? 0
          : null
    if (offset != null) date = dateIST(now, offset)
    else {
      const weekday = [
        'sunday',
        'monday',
        'tuesday',
        'wednesday',
        'thursday',
        'friday',
        'saturday',
      ].findIndex((w) => s.toLowerCase().includes(w))
      if (weekday >= 0)
        date = dateIST(
          now,
          (weekday + 7 - new Date(dateIST(now)).getUTCDay()) % 7,
        )
    }
  }
  return { date, slot }
}
export function parseAddress(raw, previous, city) {
  const a = { ...previous, city }
  let s = raw
    .trim()
    .replace(
      /^(?:.*(?:full address:|address (?:is wrong|galat hai)\.|missing tha\.|पता गलत है।|முகவரி தவறு\.|my address is |new address:))\s*/i,
      '',
    )
  s = s.replace(/^it is +/i, '')
  const pin = s
    .match(/(?:^|\D)(\d{4,8})(?=\D|$)/g)
    ?.at(-1)
    ?.match(/\d+/)?.[0]
  if (pin) {
    a.pincode = pin
    s = s
      .slice(0, s.lastIndexOf(pin))
      .replace(/[,\s]*(?:pin(?:\s?code)?|पिनकोड|பின்கோடு)?[\s,:-]*$/i, '')
  }
  if (
    !a.landmark &&
    a.line1 &&
    !pin &&
    s.length >= 2 &&
    !/\d|^(?:near|landmark|opposite)/i.test(s)
  )
    a.landmark = s
  const pair =
    s.match(
      /^(.+?)[,\s]+(?:near(?:by)?|landmark|opposite)\s*[:.-]?\s+(.+)$/i,
    ) || s.match(/^(.+),\s*([^,]+?)\s+(?:ke paas|के पास|அருகில்)$/i)
  if (pair) {
    a.line1 = pair[1].trim()
    a.landmark = pair[2].trim()
  } else if (/^(?:near |landmark[: ]|opposite )/i.test(s))
    a.landmark = s.replace(/^(?:near|landmark|opposite)[: ]+/i, '').trim()
  else if (/\d/.test(s) && s.length >= 3) {
    let parts = s
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)
    if (parts.length >= 3 && pin && !/\d/.test(parts.at(-1)) && !a.landmark)
      a.landmark = parts.pop()
    a.line1 = parts.join(', ')
  }
  return a
}
