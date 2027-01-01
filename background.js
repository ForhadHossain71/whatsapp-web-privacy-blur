// Needed for three things only: shortcuts, the toolbar badge, and starting
// protection in tabs that were already open at install or update.
importScripts("shared/settings.js");

const { update, forgetV2, actions } = WPPSettings;
const MATCH = "https://web.whatsapp.com/*";

// Starts protection in a tab that was open before this version.
//
// Chrome keeps sheets from earlier insertCSS calls, and removeCSS takes away the
// newest copy first, so "add new, then remove old" would remove the new one.
// The order is therefore: hide the page, remove old copies, add the new sheet,
// start the script, show the page. The page is never readable in between.
const HIDE = "html body { visibility: hidden !important; }";
async function protect(tabId) {
    const target = { tabId }, sheet = { target, files: ["content/mask.css"] }, hide = { target, css: HIDE };
    try {
        await chrome.scripting.insertCSS(hide);
        for (let i = 0; i < 5; i++) await chrome.scripting.removeCSS(sheet);   // no error when none is left
        await chrome.scripting.insertCSS(sheet);
        try {
            await chrome.scripting.executeScript({ target, files: ["shared/settings.js", "content/selectors.js", "content/content.js"] });
        } catch (e) {
            // Without the script the sheet would keep the page hidden for good.
            await chrome.scripting.removeCSS(sheet);
            throw e;
        }
    } catch {   // sleeping or restricted tab: the popup asks for a reload
    } finally {
        await chrome.scripting.removeCSS(hide).catch(() => {});
    }
}

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
    if (reason !== "install" && reason !== "update") return;
    try {
        await update({});   // stores defaults, or carries v2.0.0 choices over
        await forgetV2();
    } catch {}
    const tabs = await chrome.tabs.query({ url: MATCH });
    await Promise.all(tabs.map((tab) => protect(tab.id)));
    if (reason === "install") chrome.tabs.create({ url: chrome.runtime.getURL("options.html#welcome") });
});

chrome.commands.onCommand.addListener((command) => {
    const action = {
        "toggle-masking": actions.toggleMasking,
        "toggle-presentation": actions.togglePresentation,
        "toggle-cover": actions.toggleCover,
    }[command];
    if (action) update(action).catch(() => {});
});

const BADGES = {
    active: ["ON", "#15803d"],
    limited: ["!", "#b45309"],
    partial: ["!", "#b45309"],
    unknown: ["!", "#b45309"],
    covered: ["●", "#4338ca"],
    paused: ["II", "#475569"],
    off: ["OFF", "#475569"],
};
chrome.runtime.onMessage.addListener((msg, sender) => {
    if (sender.id !== chrome.runtime.id || msg?.type !== "wpp-status" || !sender.tab) return;
    const [text, color] = BADGES[msg.state] || ["", "#475569"];
    const tabId = sender.tab.id;
    chrome.action.setBadgeText({ tabId, text: msg.state === "active" && msg.presentation ? "PRE" : text }).catch(() => {});
    chrome.action.setBadgeBackgroundColor({ tabId, color }).catch(() => {});
    chrome.action.setBadgeTextColor?.({ tabId, color: "#ffffff" })?.catch(() => {});
});
