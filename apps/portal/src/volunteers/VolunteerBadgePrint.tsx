import { useEffect, useState } from "preact/hooks";
import { Button, useBranding } from "@thecaringplace/open-pantry-ui";

export function VolunteerBadgePrint({
  displayName,
  token,
}: {
  displayName: string;
  token: string;
}) {
  const { branding } = useBranding();
  const [barcodeSource, setBarcodeSource] = useState<string | null>(null);
  const [barcodeError, setBarcodeError] = useState<string | null>(null);

  useEffect(() => {
    const request = { active: true };
    setBarcodeSource(null);
    setBarcodeError(null);
    void (async () => {
      try {
        const { toSVG } = await import("bwip-js/browser");
        const svg = toSVG({
          bcid: "code128",
          text: `~OP1:${token}`,
          scale: 3,
          height: 18,
          padding: 10,
          backgroundcolor: "FFFFFF",
          barcolor: "000000",
        });
        if (request.active) {
          setBarcodeSource(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
        }
      } catch {
        if (request.active) {
          setBarcodeError("Unable to prepare the barcode. Try refreshing this page.");
        }
      }
    })();
    return () => {
      request.active = false;
    };
  }, [token]);

  return (
    <section class="mt-5 rounded-xl border border-slate-200 bg-white p-4">
      <style>{`
        @media print {
          @page { size: 4in 2.5in; margin: 0.1in; }
          body * { visibility: hidden !important; }
          .volunteer-badge-print, .volunteer-badge-print * { visibility: visible !important; }
          .volunteer-badge-print {
            position: fixed !important;
            inset: 0 !important;
            display: flex !important;
            width: 3.75in !important;
            height: 2.25in !important;
            margin: auto !important;
            padding: 0.15in !important;
            flex-direction: column !important;
            align-items: center !important;
            justify-content: center !important;
            border: 1px solid #334155 !important;
            background: white !important;
            color: #0f172a !important;
            font-family: sans-serif !important;
            text-align: center !important;
          }
          .volunteer-badge-print img { width: 100% !important; max-height: 0.95in !important; object-fit: contain !important; }
          .volunteer-badge-print h1 { margin: 0 !important; font-size: 10pt !important; }
          .volunteer-badge-print h2 { margin: 0.03in 0 !important; font-size: 16pt !important; }
          .volunteer-badge-print p { margin: 0.02in 0 !important; font-size: 8pt !important; }
          .volunteer-badge-screen-only { display: none !important; }
        }
      `}</style>
      <div class="volunteer-badge-print mx-auto flex max-w-md flex-col items-center rounded-lg border border-slate-300 p-5 text-center">
        <h1 class="text-xs font-bold tracking-widest text-slate-600">{branding.pantryName}</h1>
        <p class="mt-1 text-xs font-medium text-slate-600">Volunteer</p>
        <h2 class="mt-1 text-xl font-bold text-slate-900">{displayName}</h2>
        {barcodeSource && (
          <img class="my-2 w-full" src={barcodeSource} alt={`Barcode badge for ${displayName}`} />
        )}
        {!barcodeSource && barcodeError && (
          <p class="my-2 text-sm text-red-700" role="alert">
            {barcodeError}
          </p>
        )}
        {!barcodeSource && !barcodeError && (
          <output class="my-2 text-sm text-slate-600">Preparing barcode…</output>
        )}
      </div>
      <div class="volunteer-badge-screen-only mt-4 flex flex-wrap items-center justify-between gap-3">
        <Button disabled={!barcodeSource} type="button" onClick={() => window.print()}>
          Print badge
        </Button>
      </div>
    </section>
  );
}
