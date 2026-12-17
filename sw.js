self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

const validId = id =>
  typeof id === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

// A phone must verify that this version is active before requesting a test.
self.addEventListener('message', event => {
  if (event.data === 'btd-renewal-check-v1') event.ports?.[0]?.postMessage('btd-renewal-ready-v1');
});

self.addEventListener('push', event => {
  let payload = {};

  try {
    payload = event.data?.json() || {};
  } catch {}

  if (payload?.test === true && typeof payload.renewalTest === 'string' &&
      Number.isSafeInteger(payload.cents) && payload.cents > 0 && payload.cents <= 999999) {
    const price = '$' + (payload.cents / 100).toFixed(2).replace(/\.00$/, '');
    const examples = new Map([
      ['before30', 'Your ' + price + ' annual preservation fee is due in 30 days.'],
      ['today', 'Your ' + price + ' annual preservation fee is due today.'],
      ['late14', 'Your ' + price + ' renewal is 14 days past due. Your memories are safe during the 90-day grace period.']
    ]);
    const example = examples.get(payload.renewalTest);
    if (example) {
      event.waitUntil(self.registration.showNotification('Beyond the Dates · TEST', {
        body: 'Test only · ' + example,
        tag: 'btd-renewal-test-' + payload.renewalTest,
        data: { renewalExample: true }
      }));
      return;
    }
  }
  if (!payload || typeof payload !== 'object') payload = {};
  let body = 'You have new memorial activity.';

  if (payload.test === true) {
    body = 'Your phone notifications are working.';
  } else if (payload.eventType === 0) {
    body = 'Someone lit a candle in remembrance.';
  } else if (payload.eventType === 2) {
    body = 'There is new memory activity.';
  } else if (payload.eventType === 3) {
    body = 'You have a family invitation.';
  } else if (payload.eventType === 4) {
    body = 'A birthday you chose to remember is today.';
  } else if (payload.eventType === 5) {
    body = 'A remembrance date you chose to honor is today.';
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

  if (event.notification.data?.renewalExample === true) url.searchParams.set('renewalTest', '1');
  const id = event.notification.data?.notificationId;

  if (validId(id)) {
    url.searchParams.set('notification', id);
  }

  event.waitUntil(
    self.clients.openWindow(url.href)
  );
});
