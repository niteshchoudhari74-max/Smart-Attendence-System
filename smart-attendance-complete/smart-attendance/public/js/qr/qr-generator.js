// QR rendering via the "qrcode-generator" library (global `qrcode`, loaded by a <script> tag).

/** Draw `text` as an SVG QR code inside `el`. Error-correction level M. */
export function renderQr(el, text) {
  if (typeof window.qrcode !== "function") {
    throw new Error("QR library failed to load. Check your internet connection and reload.");
  }
  const qr = window.qrcode(0, "M"); // type 0 = pick the smallest version that fits
  qr.addData(text);
  qr.make();
  el.innerHTML = qr.createSvgTag({ cellSize: 8, margin: 4, scalable: true });
  const svg = el.querySelector("svg");
  if (svg) {
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Attendance QR code. Students scan this with the SmartAttend scanner.");
  }
}
