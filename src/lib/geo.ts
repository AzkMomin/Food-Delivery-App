/** Asks the browser for the current position, with a friendly error. */
export function currentPosition(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('This device cannot share its location.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ lat: round(position.coords.latitude), lng: round(position.coords.longitude) }),
      (error) =>
        reject(
          new Error(
            error.code === error.PERMISSION_DENIED
              ? 'Location permission is off. Allow it in your browser settings and try again.'
              : 'Could not find your location. Please try again.',
          ),
        ),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    );
  });
}

export const round = (value: number) => Math.round(value * 1e6) / 1e6;

/** Opens turn-by-turn directions in the phone's map app. */
export function directionsUrl(to: { lat: number | null; lng: number | null; address: string }): string {
  const destination = to.lat !== null && to.lng !== null ? `${to.lat},${to.lng}` : to.address;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}
