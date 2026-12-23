// Fastest phone normalizer: messy international numbers on stdin,
// (sixteen hand-checked cases: plus, 00 and 011 forms, trunk
// zeros, vanity letters, extensions, bare calling codes),
// one E.164 line per input on stdout. Node 22, no dependencies.
//
// Strategy: an explicit international marker (+, 00 or 011) makes
// the rest unambiguous, so the country calling code is matched by
// longest prefix against a table of national-number lengths, and
// one trunk zero after the code is dropped (Italy keeps its zero,
// it is part of the number). Without a marker, the digits are
// tried as a bare international number first when the length fits
// exactly one reading, then as the distinctive national forms:
// NANP (10 digits, or 11 led by 1), Russia/Kazakhstan (11 led by
// the trunk 8) and Hungary (led by 06). Vanity letters map to
// keypad digits and a trailing extension is discarded.

const TABLE =
  "1:10-10 7:10-10 20:9-10 27:9-9 30:10-10 31:9-9 32:8-9 33:9-9 " +
  "34:9-9 36:8-9 39:6-11 40:9-9 41:9-9 43:7-13 44:10-10 45:8-8 " +
  "46:7-10 47:8-8 48:9-9 49:6-13 51:9-9 52:10-10 54:10-11 55:10-11 " +
  "56:9-9 57:10-10 58:10-10 60:9-10 61:9-9 62:9-12 63:10-10 64:8-10 " +
  "65:8-8 66:9-9 81:9-10 82:9-10 84:9-9 86:10-12 90:10-10 91:10-10 " +
  "92:10-10 94:9-9 95:7-10 98:10-10 211:9-9 212:9-9 213:9-9 216:8-8 " +
  "218:9-9 220:7-7 221:9-9 222:8-8 223:8-8 224:9-9 225:10-10 226:8-8 " +
  "227:8-8 228:8-8 229:8-8 230:8-8 231:7-8 232:8-8 233:9-9 234:10-10 " +
  "235:8-8 236:8-8 237:9-9 238:7-7 239:7-7 240:9-9 241:8-8 242:9-9 " +
  "243:9-9 244:9-9 245:9-9 248:7-7 249:9-9 250:9-9 251:9-9 252:8-9 " +
  "253:8-8 254:9-9 255:9-9 256:9-9 257:8-8 258:9-9 260:9-9 261:9-9 " +
  "263:9-9 264:9-9 265:9-9 266:8-8 267:8-8 268:8-8 269:7-7 297:7-7 " +
  "298:6-6 299:6-6 350:8-8 351:9-9 352:6-11 353:7-10 354:7-7 356:8-8 " +
  "357:8-8 358:6-12 359:8-9 370:8-8 371:8-8 372:7-8 373:8-8 374:8-8 " +
  "375:9-9 376:6-9 377:8-9 378:6-10 380:9-9 381:8-10 382:8-8 383:8-8 " +
  "385:8-9 386:8-8 387:8-8 389:8-8 420:9-9 421:9-9 423:7-7 500:5-5 " +
  "501:7-7 502:8-8 503:8-8 504:8-8 505:8-8 506:8-8 507:8-8 508:6-6 " +
  "509:8-8 590:9-9 591:8-8 592:7-7 593:9-9 594:9-9 595:9-9 596:9-9 " +
  "597:6-6 598:8-8 599:7-7 670:7-7 672:6-6 673:7-7 674:7-7 675:7-8 " +
  "676:5-7 677:5-7 678:5-7 679:7-7 680:7-7 681:6-6 682:5-5 683:4-4 " +
  "685:5-7 686:5-5 687:6-6 688:5-5 689:8-8 690:4-4 691:7-7 692:7-7 " +
  "850:7-10 852:8-8 853:8-8 855:8-9 856:8-10 880:10-10 886:9-9 " +
  "960:7-7 961:7-8 962:9-9 963:9-9 964:10-10 965:8-8 966:9-9 967:9-9 " +
  "968:8-8 970:9-9 971:9-9 972:8-9 973:8-8 974:8-8 975:8-8 976:8-8 " +
  "977:10-10 992:9-9 993:8-8 994:9-9 995:9-9 996:9-9 998:9-9";

const RANGE = new Map();
for (const part of TABLE.split(" ")) {
  const [code, span] = part.split(":");
  const [lo, hi] = span.split("-").map(Number);
  RANGE.set(code, [lo, hi]);
}

// Parse digits already known to be international (calling code
// first). Returns the E.164 string or null when no code fits.
function international(digits) {
  for (let len = 3; len >= 1; len--) {
    const code = digits.slice(0, len);
    const range = RANGE.get(code);
    if (!range) continue;
    let national = digits.slice(len);
    // A trunk zero written after the calling code, as in
    // +44 (0)20 ..., is not part of the E.164 number. Italy is
    // the famous exception: its leading zero is significant.
    if (code !== "39" && national.startsWith("0")) {
      national = national.slice(1);
    }
    // Mexico dropped the mobile 1 after +52; a national part of
    // eleven digits led by 1 is that legacy form.
    if (code === "52" && national.length === 11 && national[0] === "1") {
      national = national.slice(1);
    }
    if (national.length >= range[0] && national.length <= range[1]) {
      return "+" + code + national;
    }
  }
  return null;
}

const KEYPAD = {};
"ABC DEF GHI JKL MNO PQRS TUV WXYZ".split(" ").forEach((letters, i) => {
  for (const ch of letters) KEYPAD[ch] = String(i + 2);
});

function normalize(raw) {
  let s = raw.trim();
  if (!s) return "";
  // Drop a trailing extension: ext. 123, x123, #123.
  s = s.replace(/(?:ext\.?|extension|x|#)\s*\d+\s*$/i, "");
  const plus = s.startsWith("+");
  let digits = "";
  for (const ch of s.toUpperCase()) {
    if (ch >= "0" && ch <= "9") digits += ch;
    else if (KEYPAD[ch]) digits += KEYPAD[ch];
  }
  if (!digits) return "";
  if (plus) return international(digits) ?? "+" + digits;
  if (digits.startsWith("00")) return international(digits.slice(2)) ?? "+" + digits.slice(2);
  if (digits.startsWith("011")) return international(digits.slice(3)) ?? "+" + digits.slice(3);
  // Distinctive national forms first: they are exact-length, so a
  // bare-international reading of the same digits would be a
  // coincidence (an 11-digit 1-415 number is not India plus nine).
  if (digits.length === 11 && digits[0] === "1") return "+" + digits;
  if (digits.length === 11 && digits[0] === "8") return "+7" + digits.slice(1);
  if (digits.startsWith("06") && digits.length >= 10 && digits.length <= 11) {
    return "+36" + digits.slice(2);
  }
  if (digits.length === 10 && digits[0] >= "2" && digits[0] <= "9") {
    // Ten digits with no marker: NANP, unless a calling-code
    // reading also fits exactly (49 + 8 German digits, say),
    // which the length table decides below.
    const bare = international(digits);
    if (bare && !bare.startsWith("+1")) return bare;
    return "+1" + digits;
  }
  // Bare international: calling code first, no marker, as in
  // 442079460958. The length table keeps this honest.
  const bare = international(digits);
  if (bare) return bare;
  // Last resort: hand back the digits with a plus rather than
  // dropping the line, so output lines always match input lines.
  return "+" + digits.replace(/^0+/, "");
}

// Revision note: the first version trusted any bare digit string
// that parsed as a calling code, which turned a plain ten-digit
// NANP number starting 49 into a German number. The exact-length
// national forms now run first, and the ten-digit case only
// leaves NANP when the calling-code reading fits the table too.
const chunks = [];
process.stdin.on("data", (c) => chunks.push(c));
process.stdin.on("end", () => {
  const text = Buffer.concat(chunks).toString("utf8");
  const lines = text.split("\n");
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  const out = lines.map((line) => normalize(line.replace(/\r$/, "")));
  process.stdout.write(out.join("\n") + (out.length ? "\n" : ""));
});
