// Only the iOS build with the system authentication bridge offers Google login.
(() => {
  const iosPilot = globalThis.Capacitor?.getPlatform?.() === "ios" &&
    !!globalThis.Capacitor?.isPluginAvailable?.("PolicyGoogleAuth");
  globalThis.PolicyPlatformConfig=Object.freeze({"enabled":iosPilot,"googlePilot":iosPilot,"visionJobsEnabled":false,"url":"https://gdazgrcbkbsfqihkleve.supabase.co","publishableKey":"sb_publishable_Gl8h_fS150oknW3ISnUnyQ_r2tF2cO1","supportEmail":""});
})();
