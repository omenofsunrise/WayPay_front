export const isWhatsAppChannelConnected = (
  status: string | null | undefined
): boolean => {
  const normalized = status
    ?.trim()
    .toLowerCase()
    .replace(/[\s_-]/g, "");

  return (
    normalized === "connected" || normalized === "connectionstatusconnected"
  );
};
