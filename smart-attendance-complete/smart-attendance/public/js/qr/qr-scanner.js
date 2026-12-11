// Camera QR scanning via the "html5-qrcode" library (global `Html5Qrcode`, loaded by a <script> tag).

export class QrScanner {
  /** @param {string} elementId id of an empty <div> that will host the camera preview */
  constructor(elementId) {
    this.elementId = elementId;
    this.instance = null;
    this.running = false;
  }

  async start(onDecode) {
    if (typeof window.Html5Qrcode !== "function") {
      throw new Error("The scanner library failed to load. Check your connection and reload the page.");
    }
    this.instance = new window.Html5Qrcode(this.elementId, { verbose: false });
    await this.instance.start(
      { facingMode: "environment" },
      {
        fps: 10,
        qrbox: (w, h) => { const s = Math.floor(Math.min(w, h) * 0.7); return { width: s, height: s }; },
      },
      (text) => onDecode(text),
      () => {} // per-frame "no QR found" noise
    );
    this.running = true;
  }

  async stop() {
    const inst = this.instance;
    this.instance = null;
    if (inst && this.running) {
      try { await inst.stop(); } catch { /* already stopped */ }
      try { inst.clear(); } catch { /* ignore */ }
    }
    this.running = false;
  }
}

/** Turn a camera/library failure into a message a student can act on. */
export function cameraErrorMessage(err) {
  const text = typeof err === "string" ? err : `${err?.name || ""} ${err?.message || ""}`;
  if (/NotAllowed|Permission|denied/i.test(text)) {
    return "Camera permission was denied. Allow camera access for this site in your browser settings, then try again.";
  }
  if (/NotFound|Overconstrained|no camera|Requested device not found/i.test(text)) {
    return "No camera was found on this device. You can enter the code manually instead.";
  }
  if (/NotReadable|TrackStart|in use/i.test(text)) {
    return "The camera is being used by another app. Close it and try again.";
  }
  if (/secure|https/i.test(text)) return "The camera needs a secure (HTTPS) connection.";
  return typeof err === "object" && err?.message?.includes("library") ? err.message : "The camera could not be started.";
}
