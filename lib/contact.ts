// Where sales enquiries go. Change these to route WhatsApp and email somewhere else.
export const SALES = {
  whatsapp: "918503863962",
  phoneLabel: "+91 85038 63962",
  email: "iamabhirathi@gmail.com",
};

/** The Karobar360 website, which the pen drive edition calls for its licence and for requests (it has no server of its own). */
export const K360_API = process.env.NEXT_PUBLIC_K360_API || "https://karobar360-ecru.vercel.app";

/** The pen drive edition's provider: shown on its trial, lock and activation screens. */
export const PEN_DRIVE = {
  whatsapp: "917728070898",
  phoneLabel: "+91 7728070898",
};

/** Both numbers the pen drive edition shows: the provider's, then Karobar360 sales. */
export const PEN_DRIVE_PHONES = [PEN_DRIVE, SALES];
export const penDrivePhones = () => PEN_DRIVE_PHONES.map((p) => p.phoneLabel).join(" or ");

export const waLink = (text: string, to = SALES.whatsapp) => `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
export const mailLink = (subject: string, body = "") => `mailto:${SALES.email}?subject=${encodeURIComponent(subject)}${body ? `&body=${encodeURIComponent(body)}` : ""}`;
