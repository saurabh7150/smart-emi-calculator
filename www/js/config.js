/** Everything Bada Finance may want to change without touching the app's logic. */
export const WHATSAPP = '918422013076';
/** Show the WhatsApp button in the Android and iOS apps too? The website always shows it. App stores may treat an app that leads to loans as a loan app. */
export const WHATSAPP_IN_APP = false;
export const GST_ON_FEE = 18; // % GST added to the processing fee

/** Starting values per loan type: loan in rupees, % a year, months, processing fee %. */
export const TYPES = {
  car: { amount: 500000, rate: 15.5, months: 60, maxMonths: 60, fee: 2 },
  personal: { amount: 300000, rate: 14, months: 36, maxMonths: 84, fee: 2 },
  business: { amount: 1000000, rate: 18, months: 36, maxMonths: 84, fee: 2 },
  home: { amount: 4000000, rate: 8.5, months: 240, maxMonths: 360, fee: 0.5, floating: true },
  property: { amount: 2500000, rate: 10.5, months: 180, maxMonths: 240, fee: 1, floating: true },
};
