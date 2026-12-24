// Browser entry (index.html loads it).

import { RouterProvider } from '@tanstack/solid-router'
import { lazy } from 'solid-js'
import { render } from 'solid-js/web'
import { createAppRouter } from './router'
import './styles/app.css'

const app = document.getElementById('app')!
if (import.meta.env.DEV && location.pathname === '/dev/ui') {
	const Showcase = lazy(() => import('./routes/-ui'))
	render(() => <Showcase />, app)
} else {
	const router = createAppRouter()
	render(() => <RouterProvider router={router} />, app)
}
// Hides index.html's loading notice (shell.css).
document.documentElement.setAttribute('data-started', '')
