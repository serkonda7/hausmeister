// The scanned copy of a bibliography entry: upload, progress of the text
// recognition, then every page's scan beside its text.
import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, Link, notFound } from '@tanstack/solid-router'
import {
	documentPdfUrl,
	documentZipUrl,
	type EntryDocument,
} from 'shared/src/bibliography/document'
import { m } from 'shared/src/paraglide/messages'
import { For, Match, Show, Switch } from 'solid-js'
import { StatusCard } from '~/components/bibliography/document-card'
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
import { rpc } from '~/lib/rpc'
import { steadyData } from '~/lib/steady-data'

export const Route = createFileRoute('/_authed/bibliography/$entryId')({
	beforeLoad: ({ context }) => {
		if (!context.user.canOpenMap) throw notFound()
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
		meta: [{ title: `${loaderData?.title ?? m.bib_title()} · ${m.app_name()}` }],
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

function DocumentView(props: { data: EntryDocument }) {
	const { write, busy } = useSiteWrite()
	const entry = () => props.data.entry
	const document = () => props.data.document
	const byline = () =>
		[entry().author, entry().publisher, entry().year].filter(Boolean).join(' · ')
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
				byline={byline()}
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
							<Show when={d().status !== 'reviewed'}>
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
							<Match when={d().status === 'ready' && d().canEdit}>
								<div class="stack gap-2">
									<p class="hint">{m.bib_doc_ready()}</p>
									<div class="self-start">
										<ConfirmButton
											label={m.bib_doc_finish()}
											question={m.bib_doc_finish_question()}
											destructive
											onConfirm={() =>
												write(
													() =>
														rpc.bibliography.finishReview({
															id: d().id,
														}),
													{ success: m.bib_doc_finished() },
												)
											}
										/>
									</div>
								</div>
							</Match>
						</Switch>
						<For each={d().pages}>
							{(page) => <DocumentPage page={page} canEdit={d().canEdit} />}
						</For>
					</>
				)}
			</Show>
		</div>
	)
}
