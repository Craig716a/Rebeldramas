/* Syncs the real DramaBee catalog (newest first) and featured tropes into Postgres. */
import fs from 'node:fs'
import path from 'node:path'
import { Client } from 'pg'

const ORIGIN = 'https://dramabee.app'
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const CONCURRENCY = 6
const MAX_NEW_PAGES = 1000
const tropesOnly = process.argv.includes('--tropes-only')

function loadEnv() {
  if (process.env.PRISMA_DATABASE_URL || process.env.DATABASE_URL) return
  const envPath = path.join(process.cwd(), '.env.development.local')
  if (!fs.existsSync(envPath)) return
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const match = /^\s*([\w.-]+)\s*=\s*(.*)\s*$/.exec(line)
    if (!match) continue
    let value = match[2].trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    process.env[match[1]] ??= value
  }
}

function decodeEntities(value) {
  return value
    .replace(/&#0?39;|&#x27;/gi, "'")
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
}

async function fetchHtml(url, attempt = 0) {
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
        Referer: `${ORIGIN}/`,
      },
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return await response.text()
  } catch (error) {
    if (attempt < 2) {
      await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)))
      return fetchHtml(url, attempt + 1)
    }
    throw new Error(`${url}: ${error.message}`)
  }
}

const CARD_PATTERN =
  /<article class="card" data-id="(\d+)" data-eps="(\d+)">\s*<a href="\/drama\/([^"]+)">\s*<div class="poster"><img src="([^"]+)" alt="([^"]*)"/g

function parseCards(html) {
  const cards = []
  for (const match of html.matchAll(CARD_PATTERN)) {
    const [, sourceId, eps, slug, poster, title] = match
    cards.push({
      sourceId: Number(sourceId),
      episodeCount: Number(eps),
      id: slug,
      poster,
      title: decodeEntities(title),
    })
  }
  return cards
}

async function runPool(items, worker) {
  const results = new Array(items.length)
  let cursor = 0
  const runners = Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++
      results[index] = await worker(items[index], index)
    }
  })
  await Promise.all(runners)
  return results
}

async function ensureSchema(db) {
  await db.query(`
    CREATE TABLE IF NOT EXISTS dramas (
      id text PRIMARY KEY,
      source_id integer NOT NULL UNIQUE,
      title text NOT NULL,
      poster text NOT NULL,
      episode_count integer NOT NULL,
      synopsis text,
      featured_rank integer NOT NULL,
      release_date timestamptz,
      synced_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS dramas_featured_rank_idx ON dramas (featured_rank);
    CREATE INDEX IF NOT EXISTS dramas_episode_count_idx ON dramas (episode_count);
    CREATE TABLE IF NOT EXISTS tropes (
      slug text PRIMARY KEY,
      name text NOT NULL,
      drama_count integer NOT NULL DEFAULT 0,
      featured_rank integer NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS drama_tropes (
      trope_slug text NOT NULL,
      drama_id text NOT NULL,
      position integer NOT NULL DEFAULT 0,
      PRIMARY KEY (trope_slug, drama_id)
    );
    CREATE INDEX IF NOT EXISTS drama_tropes_drama_idx ON drama_tropes (drama_id);
    CREATE TABLE IF NOT EXISTS drama_episodes (
      drama_id text NOT NULL,
      number integer NOT NULL,
      host text NOT NULL,
      url text NOT NULL,
      fetched_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (drama_id, number)
    );
  `)
}

async function insertDramas(db, rows) {
  const CHUNK = 400
  for (let offset = 0; offset < rows.length; offset += CHUNK) {
    const chunk = rows.slice(offset, offset + CHUNK)
    const params = []
    const values = chunk
      .map((row, index) => {
        const base = index * 6
        params.push(row.id, row.sourceId, row.title, row.poster, row.episodeCount, row.featuredRank)
        return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6})`
      })
      .join(',')
    await db.query(
      `INSERT INTO dramas (id, source_id, title, poster, episode_count, featured_rank)
       VALUES ${values}
       ON CONFLICT (source_id) DO UPDATE SET
         title = EXCLUDED.title,
         poster = EXCLUDED.poster,
         episode_count = EXCLUDED.episode_count,
         featured_rank = EXCLUDED.featured_rank,
         synced_at = now()`,
      params,
    )
  }
}

async function syncTrope(db, trope, featuredRank, knownDramaIds) {
  const slug = trope.slug
  const name = trope.name
  const ids = []
  const seen = new Set()
  for (let page = 1; page <= 15; page += 1) {
    const url = page === 1 ? `${ORIGIN}/trope/${slug}` : `${ORIGIN}/trope/${slug}/${page}`
    const html = await fetchHtml(url)
    const cards = parseCards(html)
    if (cards.length === 0) break
    let added = 0
    for (const card of cards) {
      if (seen.has(card.id)) continue
      seen.add(card.id)
      if (!knownDramaIds.has(card.id)) continue
      ids.push(card.id)
      added += 1
    }
    const hasNext = new RegExp(`href="/trope/${slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/${page + 1}"`).test(html)
    if (!hasNext || added === 0) break
  }

  await db.query(
    `INSERT INTO tropes (slug, name, drama_count, featured_rank)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, drama_count = EXCLUDED.drama_count, featured_rank = EXCLUDED.featured_rank`,
    [slug, name, ids.length, featuredRank],
  )
  await db.query('DELETE FROM drama_tropes WHERE trope_slug = $1', [slug])
  const CHUNK = 500
  for (let offset = 0; offset < ids.length; offset += CHUNK) {
    const chunk = ids.slice(offset, offset + CHUNK)
    const params = [slug]
    const values = chunk
      .map((id, index) => {
        params.push(id, offset + index)
        return `($1, $${params.length - 1}, $${params.length})`
      })
      .join(',')
    await db.query(
      `INSERT INTO drama_tropes (trope_slug, drama_id, position) VALUES ${values} ON CONFLICT DO NOTHING`,
      params,
    )
  }
  return ids.length
}

function extractFeaturedTropes(html) {
  const tropes = []
  const seen = new Set()
  const pattern =
    /<div class="rail-head"><h2>(.*?)<\/h2><a class="rail-more" href="\/trope\/([^"]+)">/g
  for (const match of html.matchAll(pattern)) {
    const name = decodeEntities(match[1].replace(/<[^>]+>/g, '')).trim()
    const slug = match[2]
    if (!slug || seen.has(slug)) continue
    seen.add(slug)
    tropes.push({ slug, name })
  }
  return tropes
}

async function main() {
  loadEnv()
  const databaseUrl = process.env.PRISMA_DATABASE_URL ?? process.env.DATABASE_URL
  if (!databaseUrl) throw new Error('PRISMA_DATABASE_URL or DATABASE_URL is missing')

  const db = new Client({ connectionString: databaseUrl })
  await db.connect()
  await ensureSchema(db)

  let knownDramaIds = new Set()

  if (!tropesOnly) {
    console.log('Reading DramaBee /new index...')
    const firstPage = await fetchHtml(`${ORIGIN}/new`)
    const pageLinks = [...firstPage.matchAll(/href="\/new\/(\d+)"/g)].map((match) => Number(match[1]))
    const lastPage = Math.max(1, ...pageLinks)
    if (lastPage > MAX_NEW_PAGES) {
      throw new Error(`DramaBee exposes ${lastPage} pages, above the safe limit of ${MAX_NEW_PAGES}`)
    }
    const pageCount = lastPage
    console.log(`Detected ${pageCount} catalog pages`)

    const pageUrls = Array.from({ length: pageCount }, (_, index) =>
      index === 0 ? `${ORIGIN}/new` : `${ORIGIN}/new/${index + 1}`,
    )
    const pages = await runPool(pageUrls, async (url, index) => {
      const html = index === 0 ? firstPage : await fetchHtml(url)
      if (index % 25 === 0) console.log(`  page ${index + 1}/${pageCount}`)
      return parseCards(html)
    })

    const emptyPages = pages.flatMap((cards, index) => (cards.length === 0 ? [index + 1] : []))
    if (emptyPages.length > 0) {
      throw new Error(`No drama cards parsed from catalog page(s): ${emptyPages.join(', ')}`)
    }

    const rows = []
    const seenSourceIds = new Set()
    pages.flat().forEach((card) => {
      if (knownDramaIds.has(card.id) || seenSourceIds.has(card.sourceId)) return
      knownDramaIds.add(card.id)
      seenSourceIds.add(card.sourceId)
      rows.push({ ...card, featuredRank: rows.length })
    })
    if (rows.length === 0) throw new Error('No unique dramas were parsed from the full catalog')
    console.log(`Parsed ${rows.length} unique dramas`)
    await insertDramas(db, rows)
  } else {
    const result = await db.query('SELECT id FROM dramas')
    knownDramaIds = new Set(result.rows.map((row) => row.id))
    console.log(`Loaded ${knownDramaIds.size} known dramas from Postgres`)
  }

  console.log('Syncing featured tropes...')
  const homePage = await fetchHtml(`${ORIGIN}/`)
  const featured = extractFeaturedTropes(homePage)
  console.log(`Found ${featured.length} featured tropes`)

  for (let index = 0; index < featured.length; index += 1) {
    const trope = featured[index]
    try {
      const count = await syncTrope(db, trope, index, knownDramaIds)
      console.log(`  trope ${trope.name}: ${count} dramas`)
    } catch (error) {
      console.error(`  trope ${trope.name} failed: ${error.message}`)
    }
  }

  const [{ count }] = (
    await db.query('SELECT count(*)::int AS count FROM dramas')
  ).rows
  const [{ count: tropeCount }] = (
    await db.query('SELECT count(*)::int AS count FROM tropes')
  ).rows
  console.log(`Done. ${count} dramas and ${tropeCount} tropes in the catalog.`)
  await db.end()
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
