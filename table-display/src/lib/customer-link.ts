// The address a phone opens after scanning the table QR.
// On a phone, "localhost" means the phone itself, so by default we use the
// same host the tablet loaded this page from, on the customer app's port.
const customerOrigin =
  import.meta.env.VITE_CUSTOMER_ORIGIN || `${window.location.protocol}//${window.location.hostname}:5175`;

export const tableQrLink = (qrToken: string) => `${customerOrigin}/t/${qrToken}`;