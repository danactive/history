import { describe, expect, test } from 'vitest'
import {
  buildVisitedKeywordOptions,
  buildVisitedPageData,
  buildVisitedDataFromItems,
  buildVisitedRegionCountryIndex,
  formatVisitedPlace,
  formatVisitedYears,
  getVisitedPlace,
  matchesVisitedPlace,
} from '../visited'

describe('visited location aggregation', () => {
  test('includes both ends of the rolling decade and groups recent years by country', () => {
    const data = buildVisitedPageData([
      { city: 'Spain', filename: '2016-12-15-01.jpg', photoDate: null },
      { city: 'USA', filename: '2016-12-16-01.jpg', photoDate: null },
      { city: 'US', filename: '2020-01-01.jpg', photoDate: '2026-12-16' },
      { city: 'Canada', filename: ['2021-01-01.jpg'], photoDate: null },
      { city: 'Japan', filename: '2020-01-01.jpg', photoDate: '2026-12-17' },
      { city: 'France', filename: '2020-02-31.jpg', photoDate: null },
      { city: 'Cockpit, Pacific Ocean, Aeroplane', filename: '2019-04-01.jpg', photoDate: null },
      { city: 'Atlantic Ocean, Ship', filename: '2021-11-01.jpg', photoDate: null },
    ], new Date(2026, 11, 16))
    expect(data.recent.map(({ country, years }) => [country, years])).toEqual([
      ['Canada', ['2021']], ['USA', ['2016', '2026']],
    ])
    expect(data.countries.some(visit => visit.country === 'Spain')).toBe(true)
    expect(data.countries.some(visit => visit.country === 'Aeroplane')).toBe(true)
  })

  test('clamps a leap-day cutoff and handles an empty decade', () => {
    const data = buildVisitedPageData([], new Date(2024, 1, 29))
    expect(data.start.toISOString().slice(0, 10)).toBe('2014-02-28')
    expect(data.recent).toEqual([])
  })

  test('groups explicit photo_city values by country, region, and year without fixed subdivision lists', () => {
    const result = buildVisitedDataFromItems([
      { city: 'Saskatoon, SK, Canada', filename: '1987-01-01-01.jpg', photoDate: null },
      { city: 'Honolulu, Hawaii, USA', filename: '1988-01-01-01.jpg', photoDate: null },
      { city: 'England', filename: '1999-01-01-01.jpg', photoDate: null },
      { city: 'Toronto, ON, Canada', filename: '2001-01-01-01.jpg', photoDate: null },
      { city: 'Toronto, ON, Canada', filename: '2018-01-01-01.jpg', photoDate: null },
      { city: 'Miami, Florida, USA', filename: '2004-01-01-01.jpg', photoDate: null },
      { city: 'Austin, Texas, USA', filename: '2016-01-01-01.jpg', photoDate: null },
    ])

    expect(result).toEqual([
      {
        country: 'Canada',
        years: ['1987', '2001', '2018'],
        count: 3,
        filter: { country: 'Canada', region: null },
        regions: [
          { region: 'ON', years: ['2001', '2018'], count: 2, filter: { country: 'Canada', region: 'ON' } },
          { region: 'SK', years: ['1987'], count: 1, filter: { country: 'Canada', region: 'SK' } },
        ],
      },
      {
        country: 'USA',
        years: ['1988', '2004', '2016'],
        count: 3,
        filter: { country: 'USA', region: null },
        regions: [
          { region: 'Florida', years: ['2004'], count: 1, filter: { country: 'USA', region: 'Florida' } },
          { region: 'Hawaii', years: ['1988'], count: 1, filter: { country: 'USA', region: 'Hawaii' } },
          { region: 'Texas', years: ['2016'], count: 1, filter: { country: 'USA', region: 'Texas' } },
        ],
      },
      {
        country: 'England',
        years: ['1999'],
        count: 1,
        filter: { country: 'England', region: null },
        regions: [],
      },
    ])
  })

  test('learns two-part region countries from explicit locations in the same data', () => {
    const result = buildVisitedDataFromItems([
      { city: 'Vancouver, British Columbia, Canada', filename: '2025-01-01-01.jpg', photoDate: null },
      { city: 'Victoria, BC', filename: '2024-01-01-01.jpg', photoDate: null },
      { city: 'Portland, Oregon, United States', filename: '2017-01-01-01.jpg', photoDate: null },
    ])

    expect(result).toEqual([
      {
        country: 'USA',
        years: ['2017'],
        count: 1,
        filter: { country: 'USA', region: null },
        regions: [{ region: 'Oregon', years: ['2017'], count: 1, filter: { country: 'USA', region: 'Oregon' } }],
      },
      {
        country: 'Canada',
        years: ['2024', '2025'],
        count: 2,
        filter: { country: 'Canada', region: null },
        regions: [
          { region: 'BC', years: ['2024'], count: 1, filter: { country: 'Canada', region: 'BC' } },
          { region: 'British Columbia', years: ['2025'], count: 1, filter: { country: 'Canada', region: 'British Columbia' } },
        ],
      },
    ])
  })

  test('orders countries by oldest visit and carries country years from region visits', () => {
    const result = buildVisitedDataFromItems([
      { city: 'Austin, Texas, USA', filename: '2016-01-01-01.jpg', photoDate: null },
      { city: 'Toronto, ON, Canada', filename: '2001-01-01-01.jpg', photoDate: null },
      { city: 'Tokyo, Japan', filename: '2024-01-01-01.jpg', photoDate: null },
      { city: 'Miami, Florida, USA', filename: '2004-01-01-01.jpg', photoDate: null },
    ])

    expect(result.map(country => country.country)).toEqual(['Canada', 'USA', 'Japan'])
    expect(result.map(country => country.years)).toEqual([
      ['2001'],
      ['2004', '2016'],
      ['2024'],
    ])
  })

  test('does not invent countries for two-part places without an explicit country signal', () => {
    const result = buildVisitedDataFromItems([
      { city: 'Vancouver, BC', filename: '2001-01-01-01.jpg', photoDate: null },
      { city: 'Vancouver, BC', filename: '2004-01-01-01.jpg', photoDate: null },
    ])

    expect(result).toEqual([
      {
        country: 'BC',
        years: ['2001', '2004'],
        count: 2,
        filter: { country: 'BC', region: null },
        regions: [],
      },
    ])
  })

  test('excludes unknown and non-numeric years', () => {
    const result = buildVisitedDataFromItems([
      { city: 'Canada', filename: 'photo.jpg', photoDate: null },
      { city: 'Canada', filename: 'NaN-photo.jpg', photoDate: null },
      { city: 'Canada', filename: '2010-01-01-01.jpg', photoDate: null },
    ])

    expect(result).toEqual([
      {
        country: 'Canada',
        years: ['2010'],
        count: 1,
        filter: { country: 'Canada', region: null },
        regions: [],
      },
    ])
  })

  test('derives exact visited places and matching rules for server-side filters', () => {
    const items = [
      { city: 'Nagoya, Aichi, Japan', filename: '2024-01-01-01.jpg', photoDate: null },
      { city: 'Okazaki, Aichi', filename: '2024-01-02-01.jpg', photoDate: null },
      { city: 'Tokyo, Japan', filename: '2024-01-03-01.jpg', photoDate: null },
    ]

    const regionCountryIndex = buildVisitedRegionCountryIndex(items)
    const aichi = getVisitedPlace(items[1], regionCountryIndex)
    const tokyo = getVisitedPlace(items[2], regionCountryIndex)

    expect(aichi).toEqual({ country: 'Japan', region: 'Aichi' })
    expect(tokyo).toEqual({ country: 'Japan', region: 'Tokyo' })
    expect(matchesVisitedPlace(aichi, { country: 'Japan', region: null })).toBe(true)
    expect(matchesVisitedPlace(aichi, { country: 'Japan', region: 'Aichi' })).toBe(true)
    expect(matchesVisitedPlace(aichi, { country: 'Japan', region: 'Tokyo' })).toBe(false)
    expect(formatVisitedPlace({ country: 'Japan', region: 'Aichi' })).toBe('Aichi, Japan')
    expect(formatVisitedPlace({ country: 'Japan', region: null })).toBe('Japan')
  })

  test('treats two-part city-country values as region plus country', () => {
    const items = [
      { city: 'Lisbon, Portugal', filename: '2024-01-03-01.jpg', photoDate: null },
    ]

    const regionCountryIndex = buildVisitedRegionCountryIndex(items)
    const lisbon = getVisitedPlace(items[0], regionCountryIndex)

    expect(lisbon).toEqual({ country: 'Portugal', region: 'Lisbon' })
    expect(formatVisitedPlace(lisbon!)).toBe('Lisbon, Portugal')
  })

  test('does not let learned region mappings override a real country in two-part places', () => {
    const items = [
      { city: 'Cockpit, USA, Aeroplane', filename: '2016-03-25-01.jpg', photoDate: null },
      { city: 'Washington, USA', filename: '2016-03-26-90.jpg', photoDate: null },
    ]

    const regionCountryIndex = buildVisitedRegionCountryIndex(items)
    const washington = getVisitedPlace(items[1], regionCountryIndex)

    expect(washington).toEqual({ country: 'USA', region: 'Washington' })
    expect(matchesVisitedPlace(washington, { country: 'Aeroplane', region: 'USA' })).toBe(false)
    expect(matchesVisitedPlace(washington, { country: 'USA', region: 'Washington' })).toBe(true)
  })

  test('prefers repeated two-part city-country evidence over poisoned region mappings', () => {
    const items = [
      { city: 'Cockpit, Switzerland, Aeroplane', filename: '1999-05-05-01.jpg', photoDate: null },
      { city: 'Zürich, Switzerland', filename: '1999-05-06-01.jpg', photoDate: null },
      { city: 'Lausanne, Switzerland', filename: '1999-05-06-02.jpg', photoDate: null },
    ]

    const regionCountryIndex = buildVisitedRegionCountryIndex(items)
    const zurich = getVisitedPlace(items[1], regionCountryIndex)

    expect(zurich).toEqual({ country: 'Switzerland', region: 'Zürich' })
    expect(matchesVisitedPlace(zurich, { country: 'Aeroplane', region: 'Switzerland' })).toBe(false)
    expect(matchesVisitedPlace(zurich, { country: 'Switzerland', region: 'Zürich' })).toBe(true)
  })

  test('always includes countries but only includes regions meeting the configured minimum count', () => {
    const options = buildVisitedKeywordOptions([
      { city: 'Lisbon, Portugal', filename: '2024-01-01-01.jpg', photoDate: null },
      { city: 'Lisbon, Portugal', filename: '2024-01-02-01.jpg', photoDate: null },
      { city: 'Lisbon, Portugal', filename: '2024-01-03-01.jpg', photoDate: null },
      { city: 'Lisbon, Portugal', filename: '2024-01-04-01.jpg', photoDate: null },
      { city: 'Porto, Portugal', filename: '2024-01-05-01.jpg', photoDate: null },
      { city: 'Tokyo, Japan', filename: '2024-01-06-01.jpg', photoDate: null },
    ])

    expect(options).toEqual(expect.arrayContaining([
      expect.objectContaining({ value: 'Portugal' }),
      expect.objectContaining({ value: 'Japan' }),
      expect.objectContaining({ value: 'Lisbon, Portugal' }),
    ]))
    expect(options).not.toEqual(expect.arrayContaining([
      expect.objectContaining({ value: 'Porto, Portugal' }),
      expect.objectContaining({ value: 'Tokyo, Japan' }),
    ]))
  })

  test('includes regions shorter than the configured threshold even below the normal minimum', () => {
    const options = buildVisitedKeywordOptions([
      { city: 'Banff National Park, AB, Canada', filename: '2021-07-03-37.jpg', photoDate: null },
    ])

    expect(options).toEqual(expect.arrayContaining([
      expect.objectContaining({
        label: 'AB, Canada (1)',
        value: 'AB, Canada',
        visitedPlace: { country: 'Canada', region: 'AB' },
      }),
    ]))
  })

  test('orders each country before its regions, with regions ordered by count', () => {
    const options = buildVisitedKeywordOptions([
      ...Array.from({ length: 3 }, (_, index) => ({
        city: 'Banff National Park, AB, Canada',
        filename: `2021-07-03-${index}.jpg`,
        photoDate: null,
      })),
      ...Array.from({ length: 9 }, (_, index) => ({
        city: 'Yoho National Park, BC, Canada',
        filename: `2021-07-04-${index}.jpg`,
        photoDate: null,
      })),
    ])

    expect(options.map(option => option.value)).toEqual([
      'Canada',
      'BC, Canada',
      'AB, Canada',
    ])
  })

  test('formats consecutive years as ranges', () => {
    expect(formatVisitedYears(['2015', '2018', '2019', '2020', '2021'])).toBe('2015, 2018-2021')
    expect(formatVisitedYears(['Unknown', 'NaN', '2020', '2019', '2019'])).toBe('2019-2020')
  })
})
