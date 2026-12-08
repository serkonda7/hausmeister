# Internal services page

Static list of tailnet services, served by GitHub Pages (the Copy buttons need HTTPS).

## Edit
Edit `services.json` (`name`, `url` per entry). The status dot probes the first URL.

The page is public: list nothing secret.

## Preview
```sh
bunx serve pages -l 8000
```

## Deploy
Once: repository settings → **Pages → Source: GitHub Actions**. After that, every push to `main` that touches `pages/` publishes it.

Chrome 142+ shows the dot red until you allow **Local network** access for the site.
