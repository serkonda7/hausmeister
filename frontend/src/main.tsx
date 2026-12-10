// Browser entry (index.html loads it). src/router.tsx configures Zod before any schema is built.

import { RouterProvider } from '@tanstack/solid-router'
import { render } from 'solid-js/web'
import { createAppRouter } from './router'
import './styles/app.css'

const router = createAppRouter()
render(() => <RouterProvider router={router} />, document.getElementById('app')!)
// Hides index.html's loading notice (shell.css).
document.documentElement.setAttribute('data-started', '')
