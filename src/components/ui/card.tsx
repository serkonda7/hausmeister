import { type ComponentProps, splitProps } from 'solid-js'
import { cn } from '~/lib/cn'

const make = (base: string) => (props: ComponentProps<'div'>) => {
	const [local, others] = splitProps(props, ['class'])
	return <div class={cn(base, local.class)} {...others} />
}

export const Card = make('card')
export const CardHeader = make('card-header')
export const CardTitle = make('card-title')
export const CardDescription = make('card-description')
export const CardContent = make('card-content')
export const CardFooter = make('card-footer')
