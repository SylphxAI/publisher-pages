// Enhance the already complete directory. No requests, timers or HTML injection.
const directory = document.querySelector('.directory')
const controls = directory.querySelector('[data-directory-controls]')
const search = controls.querySelector('input')
const count = controls.querySelector('[role="status"]')
const buttons = [...controls.querySelectorAll('button')]
const empty = directory.querySelector('.directory-empty')
const locale = document.documentElement.lang
const formatter = new Intl.NumberFormat(locale)
const plural = new Intl.PluralRules(locale)
const fold = (text) =>
	text
		.toLocaleLowerCase(locale)
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
const shelves = [...directory.querySelectorAll('.directory-section')].map((node) => ({
	node,
	items: [...node.querySelectorAll('[data-group]')].map((item) => ({
		item,
		group: item.dataset.group,
		text: fold(item.textContent),
	})),
}))
let group = 'all'

function render() {
	const terms = fold(search.value).trim().split(/\s+/u)
	let total = 0
	for (const { node, items } of shelves) {
		let shown = 0
		for (const { item, group: category, text } of items) {
			const match = (group === 'all' || group === category) && terms.every((term) => text.includes(term))
			if (item.hidden === match) item.hidden = !match
			if (match) shown++
		}
		node.hidden = shown === 0
		total += shown
	}
	empty.hidden = total !== 0
	const pattern = plural.select(total) === 'one' ? count.dataset.one : count.dataset.other
	const label = pattern.replace('{count}', formatter.format(total))
	if (count.textContent !== label) count.textContent = label
}

function select(value) {
	group = value
	for (const button of buttons) button.setAttribute('aria-pressed', String(button.value === group))
	render()
}
// Replace the current entry, never add a step for each filter or keystroke.
// Keep free text out of URLs and referrers. Native traversal restores scroll.
function save() {
	const url = new URL(location.href)
	if (group === 'all') url.searchParams.delete('category')
	else url.searchParams.set('category', group)
	history.replaceState({ ...history.state, catalogSearch: search.value }, '', url)
}
function restore() {
	const category = new URL(location.href).searchParams.get('category')
	search.value = history.state?.catalogSearch ?? ''
	select(buttons.some((button) => button.value === category) ? category : 'all')
}
search.addEventListener('input', () => {
	render()
	save()
})
for (const button of buttons)
	button.addEventListener('click', () => {
		select(button.value)
		save()
	})
empty.querySelector('button').addEventListener('click', () => {
	search.value = ''
	search.focus({ preventScroll: true })
	select('all')
	save()
})
restore()
window.addEventListener('popstate', restore)
controls.inert = false

// A text filter can hide the same-page destination of the footer link.
for (const link of document.querySelectorAll('a[href$="#catalog-tools"]')) {
	link.addEventListener('click', (event) => {
		if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
		if (!document.getElementById('catalog-tools').hidden) return
		search.value = ''
		select('all')
		save()
	})
}
