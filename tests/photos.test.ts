import { expect, test } from 'vitest'
import { reject } from '../server/photos.ts'

// Casos reales de Commons (título y categorías tal como llegan).
const c = (title: string, cats: string, year: number | null = 2021, desc = '') => ({ title, cats, year, raw: `${title} ${desc}`, text: `${title} ${cats} ${desc}`.toLowerCase() })
const law = { sector: ['law', 'lawyer', 'legal', 'office'] }

test('para un despacho se descartan bebés, personas concretas, grabados y fotos antiguas, y pasan las de oficina', () => {
  expect(reject(c('Baby sleeping on mother', 'Sleeping babies|Mothers'), 'lawyer family consultation', law)).toMatch(/contexto/)
  expect(reject(c("Portrait de l'avocat dijonnais Jean-Philippe Morel", 'Personality rights warning|Male lawyers from France'), 'lawyer team portrait', law)).toMatch(/persona/)
  expect(reject(c('Yordanka Bekirska - International Family Lawyer', 'CC-Zero|Family law|Self-published work', 2021, 'Photo of Yordanka Bekirska'), 'family lawyer', law)).toMatch(/persona/)
  expect(reject(c('Media lawyer Peter Bartlett at MPC event', 'Lawyers from Australia|Items with VRTS permission confirmed'), 'lawyer team', law)).toMatch(/persona/)
  expect(reject(c('Потоцький Микола', 'Lawyers from Ukraine'), 'lawyer team portrait', law)).not.toBeNull()
  expect(reject(c('A farmer telling his family, a doctor, a vicar and a lawyer Wellcome V0011022', 'Wellcome Collection images|Caricatures'), 'family lawyer', law)).toMatch(/contexto/)
  expect(reject(c('Simon M Rosenthal lawyer 1975', 'Black and white portrait photographs of men', 1975), 'lawyer office', law)).not.toBeNull()
  expect(reject(c('Sunset over the lake', 'Lakes of Finland|Sunsets'), 'lawyer office meeting', law)).toMatch(/sector/)
  expect(reject(c('Unibet Dream Team saa takkiin', 'Football teams of Finland'), 'lawyer team', law)).not.toBeNull()
  expect(reject(c('Videoconferencing background of an employment lawyer office', 'Law offices|Videoconferencing backgrounds'), 'lawyer office meeting', law)).toBeNull()
  expect(reject(c('Sourdough Bread Loaf', 'Sourdough bread|Bread loaves'), 'sourdough bread loaf', { sector: ['bakery', 'bread'] })).toBeNull()
})

test('para una clínica dental se descartan las fotos militares y de animales que mencionan algo del sector', () => {
  const dental = { sector: ['dental', 'dentist', 'teeth', 'clinic'] }
  expect(reject(c('Building Future Leaders, One Smile at a Time (9258605)', 'PD US Navy|DVIDS files uploaded by OptimusPrimeBot|Milimedia files, Spain', 2025, 'Pediatric Dentist at U.S. Naval Hospital Rota'), 'smiling family dentist', dental)).toMatch(/contexto/)
  expect(reject(c('US Navy 100822-N-1531D-100 Army Capt. Rebecca Carden calms a horse', 'Veterinary medicine', 2010, 'dental check of a horse'), 'calm dental clinic', dental)).toMatch(/contexto/)
  expect(reject(c('A dental chair in a dentist clinic in North Carolina', 'Dental chairs|Dental clinics in the United States'), 'dentist chair', dental)).toBeNull()
})

test('el blanco y negro pasa si la dirección de arte lo pide', () => {
  const bw = c('Lawyer desk with books', 'Black and white photographs|Law offices')
  expect(reject(bw, 'lawyer desk', law)).toMatch(/blanco y negro/)
  expect(reject(bw, 'lawyer desk', { ...law, allowBW: true })).toBeNull()
})

test('no pasan fotos con el rótulo o la marca de otro negocio (la panadería salió con «Ken\'s Artisan Bakery»)', () => {
  const bakery = { sector: ['bakery', 'bread'] }
  expect(reject(c("Ken's Artisan Bakery, Portland, Oregon, 2022 - 1", 'Bakeries in Oregon'), 'bakery storefront', bakery)).toMatch(/rótulo/)
  expect(reject(c('House, Popty Conwy Bakery (No 4) and Penny Farthing Sweet Shop', 'Shops in Conwy|Bakeries in Wales'), 'bakery street', bakery)).toMatch(/rótulo/)
  expect(reject(c('Small bakery storefront at dusk', 'Bakeries'), 'bakery street', bakery)).toMatch(/rótulo/)
  expect(reject(c('Freshly baked bread loaves', 'Bread|Bakeries'), 'bakery bread loaves', bakery)).toBeNull()
  expect(reject(c('Baker woman\'s hands kneading bread dough', 'Bread making|Bakers'), 'baker kneading dough', bakery)).toBeNull()
  expect(reject(c('Croissant with jam and butter - Little Miss Piggies', 'Croissants|Bakery products'), 'croissant bakery', bakery)).toMatch(/rótulo/)
  // «baker» era el apellido de una ponente en un congreso.
  expect(reject(c('Mitchell Baker @ Mozilla All-Hands 2018 Orlando (31242487587)', 'Mitchell Baker|Mozilla All-Hands 2018'), 'baker hands kneading dough', bakery)).not.toBeNull()
  expect(reject(c('Croissant, whole', 'Croissants|Bakery products'), 'croissant bakery', bakery)).toBeNull()
})
