// Only traverse to an adjacent catalog entry in this tab. A referrer alone
// could also mean a new tab; keep the static links for direct visits.
const nav = window.navigation
const previous = nav?.entries().find((entry) => entry.index === nav.currentEntry.index - 1)
if (previous?.url) {
	const url = new URL(previous.url)
	if (
		url.origin === location.origin &&
		/^\/apps(?:\/(?:de|es|fr|ja|ko|pt-br|zh-hans|zh-hant))?$/.test(url.pathname)
	) {
		for (const link of document.querySelectorAll('.crumbs a:first-child, .foot nav a:first-child')) {
			link.href = url.href
			link.addEventListener('click', (event) => {
				if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
				event.preventDefault()
				history.back()
			})
		}
	}
}
