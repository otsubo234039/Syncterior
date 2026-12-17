
function detectDevice() {
  const ua = navigator.userAgent;

  // Chrome・Edgeなど
  if (navigator.userAgentData?.mobile !== undefined) {
    return navigator.userAgentData.mobile ? 'mobile' : 'desktop';
  }

  // iPhone・Android・iPadなど
  const isMobile =
    /iPhone|iPod|iPad|Android.*Mobile|Windows Phone/i.test(ua) ||
    (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);

  return isMobile ? 'mobile' : 'desktop';
}

export function useDeviceType() {
  const device = detectDevice();

  return {
    device,
    isMobile: device === 'mobile',
    isDesktop: device === 'desktop',
  };
}
