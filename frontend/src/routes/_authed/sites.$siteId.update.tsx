// Update a site with an AI's research, in two steps like the import (map.import.tsx):
// copy the prompt and paste the answer, then check what would change.
import { useQuery } from '@tanstack/solid-query'
import { createFileRoute, notFound, useNavigate } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import type { SiteDetail } from 'shared/src/sites/types'
import { createMemo, createSignal, Show } from 'solid-js'
import { AI_ANSWER_ID, AiAnswerFields } from '~/components/ai-import/answer-fields'
import { BackButton } from '~/components/back-button'
import { isMissing, NotFoundCard } from '~/components/items/not-found'
import { updatePrompt } from '~/components/sites/import-prompt'
import { UPDATE_RESULT_ID, UpdateChanges } from '~/components/sites/update-changes'
import { parseUpdate } from '~/components/sites/update-parse'
import { useSiteWrite } from '~/components/sites/use-site-write'
import { Button } from '~/components/ui/button'
import { PageHeader } from '~/components/ui/page-header'
import { useUnsavedChanges } from '~/components/unsaved-changes'
import { rpc, type RpcInput } from '~/lib/rpc'
import { siteQuery } from '~/lib/sites/queries'
import { steadyData } from '~/lib/steady-data'

export const Route = createFileRoute('/_authed/sites/$siteId/update')({
	loader: async ({ context, params }) => {
		if (params.siteId.length > 64) throw notFound()
		try {
			const site = await context.queryClient.ensureQueryData(siteQuery(params.siteId))
			return { name: site.name }
		} catch (err) {
			if (isMissing(err, ['SITE_NOT_FOUND'])) throw notFound()
			throw err
		}
	},
	head: ({ loaderData }) => ({
		meta: [
			{
				title: `${m.siteupdate_title({ name: loaderData?.name ?? '' })} · ${m.area_spurnase()}`,
			},
		],
	}),
	notFoundComponent: () => <NotFoundCard kind="site" />,
	component: UpdatePage,
})

function UpdatePage() {
	const params = Route.useParams()
	const q = useQuery(() => siteQuery(params().siteId))
	const site = steadyData(q)
	return (
		<Show
			when={site()}
			fallback={
				<Show when={q.isError}>
					<NotFoundCard kind="site" />
				</Show>
			}
		>
			{(site) => (
				<Show when={site().id} keyed>
					{(_id) => (
						<Show
							when={site().level !== 'view'}
							fallback={<p role="alert">{m.siteform_forbidden()}</p>}
						>
							<Update site={site()} />
						</Show>
					)}
				</Show>
			)}
		</Show>
	)
}

const focusSoon = (id: string) => queueMicrotask(() => document.getElementById(id)?.focus())

function Update(props: { site: SiteDetail }) {
	const navigate = useNavigate()
	const { write, busy } = useSiteWrite()
	const [text, setText] = createSignal('')
	/** The answer being checked; compared again whenever the site is loaded anew. */
	const [answer, setAnswer] = createSignal<string>()
	const [missing, setMissing] = createSignal(false)
	const [saved, setSaved] = createSignal(false)
	useUnsavedChanges(() => !saved() && !!text().trim())

	const result = createMemo(() => {
		const given = answer()
		return given === undefined ? undefined : parseUpdate(given, props.site)
	})
	const changes = () => {
		const r = result()
		return r && !('error' in r) ? r : undefined
	}
	const error = () => {
		const r = result()
		if (missing()) return m.siteimport_json_missing()
		return r && 'error' in r ? r.error : undefined
	}

	function next(e: SubmitEvent) {
		e.preventDefault()
		const given = text().trim()
		setMissing(!given)
		setAnswer(given || undefined)
		focusSoon(changes() ? UPDATE_RESULT_ID : AI_ANSWER_ID)
	}
	function change() {
		setAnswer(undefined)
		focusSoon(AI_ANSWER_ID)
	}
	const save = (input: RpcInput<'sites', 'extend'>) =>
		write(() => rpc.sites.extend(input), {
			success: m.siteupdate_done(),
			done: () => {
				setSaved(true)
				return navigate({
					to: '/sites/$siteId',
					params: { siteId: input.id },
					replace: true,
				})
			},
		})

	return (
		<div class="siteform stack gap-4">
			<PageHeader title={m.siteupdate_title({ name: props.site.name })} />
			<Show
				when={changes()}
				fallback={
					<form class="stack gap-3 inline-fields" noValidate onSubmit={next}>
						<AiAnswerFields
							prompt={() => updatePrompt(props.site)}
							hint={m.siteupdate_prompt_hint()}
							value={text()}
							error={error()}
							onInput={(value) => {
								setText(value)
								setAnswer(undefined)
								setMissing(false)
							}}
						/>
						<div class="save-bar save-bar-sticky">
							<div class="cluster gap-2">
								<Button type="submit" size="lg" class="grow">
									{m.siteimport_next()}
								</Button>
								<BackButton
									to="/sites/$siteId"
									params={{ siteId: props.site.id }}
								/>
							</div>
						</div>
					</form>
				}
			>
				{(found) => (
					<UpdateChanges
						site={props.site}
						changes={found()}
						busy={busy()}
						onChange={change}
						onSave={(input) => void save(input)}
					/>
				)}
			</Show>
		</div>
	)
}
