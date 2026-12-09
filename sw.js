self.addEventListener('push', event => {
    event.waitUntil(
        self.registration.showNotification(
            'Beyond the Dates',
            {
                body: 'Your staging phone notification is working.',
                tag: 'btd-staging-test'
            }
        )
    );
});

self.addEventListener('notificationclick', event => {
    event.notification.close();

    event.waitUntil(
        clients.openWindow(
            new URL(
                '?account=dashboard',
                self.registration.scope
            ).href
        )
    );
});
