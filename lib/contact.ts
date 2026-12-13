// Where sales enquiries go. Change these to route WhatsApp and email somewhere else.
export const SALES = {
  whatsapp: "918503863962",
  phoneLabel: "+91 85038 63962",
  email: "iamabhirathi@gmail.com",
};

/** Where the website's chat bubble (components/ChatBot.tsx) sends visitors: Abhishek's own WhatsApp for now.
 *  When the WhatsApp Business account is ready, put its number here. */
export const CHAT = { whatsapp: SALES.whatsapp };

/** The Sankhya OS website, which the pen drive edition calls for its licence and for requests (it has no server of its own). */
export const K360_API = process.env.NEXT_PUBLIC_K360_API || "https://www.sankhyaos.co.in";

/** The pen drive edition's provider: shown on its trial, lock and activation screens. */
export const PEN_DRIVE = {
  whatsapp: "917728070898",
  phoneLabel: "+91 77280 70898",
};

/** The numbers the website shows to call: Sankhya OS sales (Abhishek), then Vedant. */
export const CALL_PHONES = [SALES, PEN_DRIVE];

/** Both numbers the pen drive edition shows: the provider's, then Sankhya OS sales. */
export const PEN_DRIVE_PHONES = [PEN_DRIVE, SALES];
export const penDrivePhones = () => PEN_DRIVE_PHONES.map((p) => p.phoneLabel).join(" or ");

export const waLink = (text: string, to = SALES.whatsapp) => `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
export const mailLink = (subject: string, body = "") => `mailto:${SALES.email}?subject=${encodeURIComponent(subject)}${body ? `&body=${encodeURIComponent(body)}` : ""}`;
