import { type LinkProps, useCanGoBack, useNavigate, useRouter } from '@tanstack/solid-router'
import { m } from 'shared/src/paraglide/messages'
import { Button, type ButtonProps } from '~/components/ui/button'

/** "Cancel" of a page with a form: back to the page before it, or to `to` if the app was opened here. */
export function BackButton(
	props: Pick<LinkProps, 'to' | 'params'> & Pick<ButtonProps, 'variant' | 'size'>,
) {
	const router = useRouter()
	const navigate = useNavigate()
	const canGoBack = useCanGoBack()
	return (
		<Button
			variant={props.variant ?? 'outline'}
			size={props.size ?? 'lg'}
			onClick={() => {
				if (canGoBack()) router.history.back()
				else void navigate({ to: props.to, params: props.params, replace: true })
			}}
		>
			{m.common_cancel()}
		</Button>
	)
}
