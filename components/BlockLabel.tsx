import QRCode from "qrcode";
import { SITE_URL } from "@/lib/site";

// Home page: a copy of the QR label Sankhya OS prints for each block (see components/stone/QrLabels.tsx),
// filled with a block from the sample company. The code opens the demo.
export default async function BlockLabel({ className = "" }: { className?: string }) {
  const svg = await QRCode.toString(`${SITE_URL}/stone/demo`, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#111111", light: "#00000000" } });
  return (
    <div className={`flex w-[290px] gap-3.5 rounded-[10px] bg-white p-3.5 text-[#111] shadow-[0_1px_0_rgba(0,0,0,0.06),0_22px_40px_-18px_rgba(0,0,0,0.55)] sm:w-[330px] sm:p-4 ${className}`}>
      <div className="h-[104px] w-[104px] shrink-0 sm:h-[116px] sm:w-[116px] [&_svg]:h-full [&_svg]:w-full" role="img" aria-label="QR code that opens the sample company" dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="min-w-0 text-[12.5px] leading-snug">
        <div className="cond whitespace-nowrap text-[23px]">MK-A-0917</div>
        <div className="mt-1 font-semibold">Makrana Albeta</div>
        <div className="num">210 × 140 × 125 cm</div>
        <div className="num">9.8 t, 3.68 CBM</div>
        <div className="truncate">Ulodi quarry, Makrana</div>
        <div className="mt-1 text-[10.5px] text-black/60">Shree Shyam Marbles</div>
      </div>
    </div>
  );
}
