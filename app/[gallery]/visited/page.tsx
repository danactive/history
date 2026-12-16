import type { Metadata } from 'next'
import { connection } from 'next/server'
import { Suspense } from 'react'
import Link from '../../../src/components/Link'
import VisitedMapLayout from '../../../src/components/VisitedMap'
import {
  formatFilterQuery,
  type FilterQueryNode,
  type FilterQueryTerm,
} from '../../../src/lib/filter-query'
import {
  generateGalleryStaticParams,
  type GalleryParams,
  type RouteParamsProps,
} from '../../../src/lib/server/page-route'
import type { RegionVisit } from '../../../src/lib/visited'
import { formatVisitedYears, getVisitedData } from '../../../src/lib/visited'
import type { Gallery as GalleryName, VisitedPlace } from '../../../src/types/common'
import styles from './styles.module.css'
import CountryNames from './CountryNames'

export async function generateStaticParams() {
  return generateGalleryStaticParams()
}

export const metadata: Metadata = {
  title: 'Visited - History App',
}

function formatYears(years: string[]) {
  const formattedYears = formatVisitedYears(years)
  return formattedYears ? ` ${formattedYears}` : ''
}

function buildVisitedHref(gallery: GalleryName, filter: VisitedPlace) {
  const country: FilterQueryTerm = { type: 'term', kind: 'country', value: filter.country }
  const filterQuery: FilterQueryNode = filter.region
    ? {
        type: 'and',
        children: [country, { type: 'term', kind: 'region', value: filter.region }],
      }
    : country
  const query = formatFilterQuery(filterQuery)
  const searchParams = new URLSearchParams({ query })

  return `/${gallery}/all?${searchParams.toString()}`
}

export default function VisitedServer(props: RouteParamsProps<GalleryParams>) {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <VisitedServerContent {...props} />
    </Suspense>
  )
}

async function VisitedServerContent(props: RouteParamsProps<GalleryParams>) {
  const { gallery } = await props.params
  await connection()
  const { countries, recent, start, end } = await getVisitedData(gallery, new Date())
  const dates = new Intl.DateTimeFormat('en-CA', { dateStyle: 'medium', timeZone: 'UTC' })

  return (
    <main className={styles.page}>
      <VisitedMapLayout countries={countries}>
        <a className={styles.jump} href="#past-10-years">Past 10 years</a>
        <h1>Countries</h1>
        <ol className={styles.countries}>
          {countries.map(country => (
            <li key={country.country} className={styles.country}>
              <span className={styles.countryLine} data-visited-country={country.country}>
                <span>{country.country}{formatYears(country.years)}</span>
                {' '}
                <span className={styles.count}>
                  (
                  <Link className={styles.countLink} href={buildVisitedHref(gallery, country.filter)}>
                    {country.count}
                  </Link>
                  )
                </span>
              </span>
              {country.regions.length > 0 && (
                <ol className={styles.regions}>
                  {country.regions.map((region: RegionVisit) => (
                    <li key={region.region}>
                      <span>{region.region}{formatYears(region.years)}</span>
                      {' '}
                      <span className={styles.count}>
                        (
                        <Link className={styles.countLink} href={buildVisitedHref(gallery, region.filter)}>
                          {region.count}
                        </Link>
                        )
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </li>
          ))}
        </ol>
      </VisitedMapLayout>
      <section className={styles.recent} aria-labelledby="past-10-years">
        <h2 id="past-10-years">Countries visited in the past 10 years</h2>
        <p>
          <strong>{recent.length} {recent.length === 1 ? 'country' : 'countries'}</strong>
          {' · '}{dates.formatRange(start, end)}
        </p>
        {recent.length > 0 ? (
          <>
            <CountryNames names={recent.map(({ country }) => country).join(', ')} />
            <ul className={styles.recentList}>
              {recent.map(({ country, years, filter }) => (
                <li key={country}>
                  <Link href={buildVisitedHref(gallery, filter)}>{country}</Link>
                  <span>{formatVisitedYears(years)}</span>
                </li>
              ))}
            </ul>
            <p className={styles.note}>Select a country to see its photos from all years.</p>
          </>
        ) : <p>No dated photos with a country were found in this period.</p>}
      </section>
    </main>
  )
}
