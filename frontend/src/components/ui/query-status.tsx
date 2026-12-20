import { m } from 'shared/src/paraglide/messages'
import { Match, Switch } from 'solid-js'

/** Render alongside the list so existing rows stay visible after a failed refresh. */
export function QueryStatus(props: { pending: boolean; error?: string; empty?: string }) {
	return (
		<Switch>
			<Match when={props.error}>
				{(error) => (
					<p role="alert" class="error-text">
						{error()}
					</p>
				)}
			</Match>
			<Match when={props.pending}>
				<p role="status" class="muted">
					{m.common_loading()}
				</p>
			</Match>
			<Match when={props.empty}>
				{(empty) => (
					<p role="status" class="muted">
						{empty()}
					</p>
				)}
			</Match>
		</Switch>
	)
}
