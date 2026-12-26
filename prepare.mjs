// Build a small, phone-free replay catalogue. Do not import expected answers at runtime.
import fs from 'node:fs'
const read = (name) =>
  fs
    .readFileSync('fixtures/' + name + '.jsonl', 'utf8')
    .trim()
    .split('\n')
    .map(JSON.parse)
const rows = read('ndr_events')
const samples = read('sample_conversations')
const counts = [30, 46, 35, 58, 40, 54, 37]
const out = []
for (let day = 0; day < 7; day++) {
  for (let n = 0; n < counts[day]; n++) {
    const i = out.length
    const { customer_turns, language, reason_code, brand, city } = samples[i]
    const { awb, customer, attempt_no, cod_amount, ndr_id } = rows[i]
    out.push({
      day,
      n,
      max: counts[day],
      turns: customer_turns,
      e: {
        ndr_id,
        awb,
        customer: { name: customer.name, preferred_language: language },
        city,
        reason_code,
        brand,
        attempt_no,
        cod_amount,
      },
    })
  }
}
fs.writeFileSync('core/catalog.json', JSON.stringify(out))
