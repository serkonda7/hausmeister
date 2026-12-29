// The scanned copy of a bibliography entry: upload, progress of the text
// recognition, then every page's scan. `?page=12&q=…` opens it at a page with the words
// of a search marked.
import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link, notFound } from '@tanstack/solid-router'
import {
	documentPdfUrl,
	documentZipUrl,
	type EntryDocument,
	MAX_PDF_PAGES,
} from 'shared/src/bibliography/document'
import { searchTerms } from 'shared/src/bibliography/words'
import { m } from 'shared/src/paraglide/messages'
import { can } from 'shared/src/roles/rights'
import {
	createEffect,
	createMemo,
	createSignal,
	For,
	Match,
	on,
	onCleanup,
	Show,
	Switch,
} from 'solid-js'
import { EntryByline } from '~/components/bibliography/author-links'
import { StatusCard } from '~/components/bibliography/document-card'
import { DocumentNav } from '~/components/bibliography/document-nav'
import { DocumentPage } from '~/components/bibliography/document-page'
import { DocumentUpload } from '~/components/bibliography/document-upload'
import { ConfirmButton } from '~/components/confirm-dialog'
import { isMissing } from '~/components/items/not-found'
import { useSiteWrite } from '~/components/sites/use-site-write'
import { BreadcrumbItem, Breadcrumbs } from '~/components/ui/breadcrumbs'
import { Button, buttonVariants } from '~/components/ui/button'
import { Icon } from '~/components/ui/icons'
import { PageHeader } from '~/components/ui/page-header'
import { documentQuery } from '~/lib/bibliography/queries'
import { usePagePosition } from '~/lib/bibliography/use-page-position'
import { rpc } from '~/lib/rpc'
import { int, str } from '~/lib/search-params'
import { steadyData } from '~/lib/steady-data'

type DocumentSearch = { page?: number; q?: string }

export const Route = createFileRoute('/_authed/bibliography/$entryId')({
	validateSearch: (raw: Record<string, unknown>): DocumentSearch => ({
		page: int(raw.page, 1, MAX_PDF_PAGES),
		// A hand-written `?q=1920` arrives as a number.
		q: str(typeof raw.q === 'number' ? String(raw.q) : raw.q, 100),
	}),
	beforeLoad: ({ context }) => {
		if (!can(context.user, 'map.read')) throw notFound()
	},
	loader: async ({ context, params }) => {
		if (params.entryId.length > 64) throw notFound()
		try {
			const { entry } = await context.queryClient.ensureQueryData(
				documentQuery(params.entryId),
			)
			return { title: entry.title }
		} catch (err) {
			if (isMissing(err, ['BIBLIOGRAPHY_NOT_FOUND'])) throw notFound()
			throw err
		}
	},
	head: ({ loaderData }) => ({
		meta: [{ title: `${loaderData?.title ?? m.bib_title()} · ${m.area_spurnase()}` }],
	}),
	component: DocumentRoute,
})

function DocumentRoute() {
	const params = Route.useParams()
	const q = useQuery(() => documentQuery(params().entryId))
	const data = steadyData(q)
	return (
		<Show when={data()}>
			{(data) => (
				<Show when={data().entry.id} keyed>
					{(_id) => <DocumentView data={data()} />}
				</Show>
			)}
		</Show>
	)
}

type Document = NonNullable<EntryDocument['document']>

function DocumentView(props: { data: EntryDocument }) {
	const { write, busy } = useSiteWrite()
	const entry = () => props.data.entry
	const document = () => props.data.document
	return (
		<div class="stack gap-4">
			<Breadcrumbs>
				<BreadcrumbItem first>
					<Link to="/bibliography" class="link touch-line">
						{m.bib_title()}
					</Link>
				</BreadcrumbItem>
				<BreadcrumbItem current>{entry().title}</BreadcrumbItem>
			</Breadcrumbs>
			<PageHeader
				title={entry().title}
				description={entry().subtitle ?? undefined}
				byline={
					(entry().author || entry().publisher || entry().year) && (
						<EntryByline
							author={entry().author}
							details={[entry().publisher, entry().year]}
						/>
					)
				}
			>
				<Show when={document()}>
					{(d) => (
						<div class="cluster">
							<Show when={d().pagesDone}>
								<a
									href={documentZipUrl(d().id)}
									class={buttonVariants({ variant: 'outline' })}
									download=""
								>
									<Icon name="file-text" size={16} />
									{m.bib_doc_download()}
								</a>
							</Show>
							<Show when={d().hasPdf}>
								<a
									href={documentPdfUrl(d().id)}
									class={buttonVariants({ variant: 'outline' })}
									target="_blank"
									rel="noopener noreferrer"
								>
									<Icon name="external-link" size={16} />
									{m.bib_doc_pdf()}
								</a>
							</Show>
							<Show when={d().hasPdf && d().status === 'ready' && d().canEdit}>
								<ConfirmButton
									label={m.bib_doc_pdf_delete()}
									question={m.bib_doc_pdf_delete_question()}
									size="default"
									destructive
									onConfirm={() =>
										write(() => rpc.bibliography.deletePdf({ id: d().id }), {
											success: m.bib_doc_pdf_deleted(),
										})
									}
								/>
							</Show>
							<Show when={d().canEdit}>
								<ConfirmButton
									label={m.bib_doc_delete()}
									question={m.bib_doc_delete_question({ title: entry().title })}
									size="icon"
									ariaLabel={m.bib_doc_delete()}
									destructive
									onConfirm={() =>
										write(() => rpc.bibliography.deleteDocument({ id: d().id }))
									}
								>
									<Icon name="trash" size={16} />
								</ConfirmButton>
							</Show>
						</div>
					)}
				</Show>
			</PageHeader>
			<Show
				when={document()}
				fallback={
					<Show when={entry().canEdit} fallback={<p class="hint">{m.bib_doc_none()}</p>}>
						<DocumentUpload entryId={entry().id} />
					</Show>
				}
			>
				{(d) => (
					<>
						<Switch>
							<Match when={d().status === 'waiting' || d().status === 'running'}>
								<div role="status">
									<StatusCard
										document={d()}
										note={
											d().status === 'waiting'
												? m.bib_doc_waiting_note()
												: m.bib_doc_running_note()
										}
									/>
								</div>
							</Match>
							<Match when={d().status === 'failed'}>
								<StatusCard document={d()}>
									<Show when={d().canEdit}>
										<Button
											size="sm"
											disabled={busy()}
											onClick={() =>
												void write(() =>
													rpc.bibliography.retryDocument({ id: d().id }),
												)
											}
										>
											{m.bib_doc_retry()}
										</Button>
									</Show>
								</StatusCard>
							</Match>
						</Switch>
						<DocumentPages entry={entry()} document={d()} />
					</>
				)}
			</Show>
		</div>
	)
}

function DocumentPages(props: { entry: EntryDocument['entry']; document: Document }) {
	const d = () => props.document
	const { current, goTo } = usePagePosition(() => d().pages.length)
	const reveal = useSearchTarget(goTo)
	const search = Route.useSearch()
	const terms = createMemo(() => searchTerms(search().q ?? ''))

	return (
		<Show when={d().pages.length}>
			<DocumentNav
				pages={d().pages}
				pageCount={d().pageCount}
				current={current()}
				onGo={goTo}
			/>
			<For each={d().pages}>
				{(page) => (
					<DocumentPage
						page={page}
						entry={props.entry}
						canEdit={d().canEdit}
						terms={terms()}
						reveal={reveal(page.number)}
					/>
				)}
			</For>
		</Show>
	)
}

/**
 * Goes to the page the URL names, and on a search on to its first mark once the words are
 * there. Returns what the page of that number calls with its mark.
 */
function useSearchTarget(goTo: (number: number, focus?: boolean, onLanded?: () => void) => void) {
	const search = Route.useSearch()
	/** The page still waiting for its mark. */
	const [target, setTarget] = createSignal<number>()
	let frame = 0
	// Someone who scrolls meanwhile stays where they are.
	const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const
	const stop = () => {
		cancelAnimationFrame(frame)
		for (const type of events) window.removeEventListener(type, stop)
		setTarget(undefined)
	}
	onCleanup(stop)

	createEffect(
		on(
			() => `${search().page} ${search().q}`,
			() => {
				stop()
				const { page, q } = search()
				if (!page) return
				// A frame later the router has reset the scroll position, or restored it on the
				// way back: then the reader stays where they were.
				frame = requestAnimationFrame(() => {
					if (window.scrollY) return
					for (const type of events)
						window.addEventListener(type, stop, { passive: true })
					goTo(page, false, () => q && setTarget(page))
				})
			},
		),
	)

	const show = (mark: HTMLElement) => {
		stop()
		const { top, bottom } = mark.getBoundingClientRect()
		const bar = Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)
		if (top < (bar || 0) || bottom > window.innerHeight)
			window.scrollBy({ top: top - window.innerHeight / 3, behavior: 'instant' })
	}
	return (number: number) => (target() === number ? show : undefined)
}
