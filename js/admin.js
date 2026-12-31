/**
 * Standalone Admin Bootstrapper (admin.html)
 * Mounts the shared Server Control Center directly.
 */
(() => {
  'use strict';

  const host = document.getElementById('scc-admin-host');
  if (host && window.ServerControlCenter) {
    window.ServerControlCenter.mount(host, {
      initialSetupMode: !window.SupabaseClientFactory.isConfigured(),
      onExitToEnvelope: () => {
        window.location.href = 'index.html';
      }
    });
  }
})();
