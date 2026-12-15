self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

const validId = id =>
  typeof id === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

self.addEventListener('push', event => {
  let payload = {};

  try {
    payload = event.data?.json() || {};
  } catch {}

  let body = 'You have new memorial activity.';

  if (payload.test === true) {
    body = 'Your phone notifications are working.';
  } else if (payload.eventType === 0) {
    body = 'Someone lit a candle in remembrance.';
  } else if (payload.eventType === 2) {
    body = 'Someone shared a new memory.';
  }

  const options = { body };

  if (payload.test === true) {
    options.tag = 'btd-staging-test';
  } else if (validId(payload.notificationId)) {
    options.tag = 'btd-' + payload.notificationId;
    options.data = {
      notificationId: payload.notificationId
    };
  }

  event.waitUntil(
    self.registration.showNotification(
      'Beyond the Dates',
      options
    )
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();

  const url = new URL(
    '?account=dashboard',
    self.registration.scope
  );

  const id = event.notification.data?.notificationId;

  if (validId(id)) {
    url.searchParams.set('notification', id);
  }

  event.waitUntil(
    self.clients.openWindow(url.href)
  );
});
