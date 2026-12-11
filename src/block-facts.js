import { tr } from './i18n-rtl.js';
import { PROJECT } from './project.config.js';

// Sakeni info card (Info Card / საკენი_ინფოქარდი.docx). Numbers are copied from it, not calculated,
// except the residential floors, apartment count and mix, which follow the biograpi.ge catalogue (floors 8–35, 386).
// Location and amenities come first. Parking and the penthouses are not shown on this site.
// Offices and commercial space are labels only.
const L = (ka, en, ru) => ({ ka, en, ru, he: tr('he', en), ar: tr('ar', en) });
const S = (text) => L(text, text, text);
const row = (label, lines) => ({ label, lines });
const group = (title, rows) => ({ title, rows });

const facts = [
  group(L('მდებარეობა', 'Location', 'Расположение'), [
    row(L('მისამართი', 'Address', 'Адрес'), [PROJECT.address]),
    row(L('რუკა', 'Map', 'Карта'), [{ ...S(PROJECT.map.google), href: PROJECT.map.google }]),
    row(L('მეტრო „სამედიცინო უნივერსიტეტი“', 'Medical University metro', 'Метро «Медицинский университет»'), [L('2 წუთი', '2 minutes', '2 минуты')]),
    row(L('ავტობუსის გაჩერება', 'Bus stop', 'Автобусная остановка'), [L('2 წუთი', '2 minutes', '2 минуты')]),
  ]),
  group(L('ინფრასტრუქტურა', 'Amenities', 'Инфраструктура'), [
    row(L('ლობი', 'Lobby', 'Лобби'), [L('მიწისპირა სართულზე, კონსიერჟის მომსახურებით', 'Ground floor, with concierge', 'Цокольный этаж, с консьержем')]),
    row(L('საცურაო აუზი და ფიტნეს დარბაზი', 'Pool and gym', 'Бассейн и фитнес-зал'), [L('მე-6 სართული', 'Floor 6', '6-й этаж')]),
    row(L('გამწვანებული ტერასა', 'Green terrace', 'Озеленённая терраса'), [L('2200 მ², მე-7 სართული', '2,200 m², floor 7', '2200 м², 7-й этаж')]),
    row(L('პადელის კორტი', 'Padel court', 'Корт для падела'), [S('1')]),
    row(L('მიწისპირა სართულზე', 'On the ground floor', 'На цокольном этаже'), [L('კაფე-რესტორანი, აფთიაქი, საქართველოს ბანკი (სოლო), გასტრონომი', 'Café-restaurant, pharmacy, Bank of Georgia (SOLO), delicatessen', 'Кафе-ресторан, аптека, Банк Грузии (SOLO), гастроном')]),
    row(L('ლიფტები', 'Lifts', 'Лифты'), [L('საცხოვრებელი ნაწილი: 2 სამგზავრო, 2 სატვირთო', 'Residential part: 2 passenger, 2 goods', 'Жилая часть: 2 пассажирских, 2 грузовых')]),
    row(L('კიბის უჯრედი', 'Stair cores', 'Лестничные клетки'), [S('2')]),
  ]),
  group(L('სართულიანობა', 'Storeys', 'Этажность'), [
    row(L('მიწისქვეშა', 'Below ground', 'Подземных'), [S('2')]),
    row(L('მიწის ზედა', 'Above ground', 'Надземных'), [S('36')]),
    row(L('საცხოვრებელი', 'Residential', 'Жилые'), [L('სართულები 8–35', 'Floors 8–35', 'Этажи 8–35')]),
  ]),
  group(L('ფუნქციები', 'Uses', 'Назначение'), [
    row(L('კომერციული სივრცე', 'Commercial space', 'Коммерческие площади'), [
      L('მიწისპირა სართული, 2735 მ² (მხოლოდ წარწერა)', 'Ground floor, 2,735 m² (label only)', 'Цокольный этаж, 2735 м² (только подпись)'),
    ]),
    row(L('ოფისები', 'Offices', 'Офисы'), [L('მე-5–7 სართულები (მხოლოდ წარწერა)', 'Floors 5–7 (label only)', '5–7-й этажи (только подпись)')]),
    row(L('საცხოვრებელი', 'Residential', 'Жильё'), [
      L('სართულზე 13 ან 14 ბინა, სულ 386 ბინა', '13 or 14 apartments a floor, 386 in all', '13 или 14 квартир на этаже, всего 386'),
      L('14 ბინიან სართულზე: 1 სტუდიო, 9 ერთსაძინებლიანი, 4 ორსაძინებლიანი', 'A 14-apartment floor: 1 studio, 9 one-bedroom, 4 two-bedroom', 'На этаже с 14 квартирами: 1 студия, 9 с одной спальней, 4 с двумя'),
      L('13 ბინიან სართულზე: 9 ერთსაძინებლიანი, 3 ორსაძინებლიანი, 1 სამსაძინებლიანი', 'A 13-apartment floor: 9 one-bedroom, 3 two-bedroom, 1 three-bedroom', 'На этаже с 13 квартирами: 9 с одной спальней, 3 с двумя, 1 с тремя'),
    ]),
    row(L('ჭერის სიმაღლე', 'Ceiling height', 'Высота потолка'), [L('3,00 მ', '3.00 m', '3,00 м')]),
  ]),
  group(L('ფასადი', 'Facade', 'Фасад'), [
    row(L('პედესტალი', 'Podium', 'Подиум'), [L('ტერაკოტა', 'Terracotta', 'Терракота')]),
    row(L('საცხოვრებელი ნაწილი', 'Residential part', 'Жилая часть'), [L('ტერაკოტა', 'Terracotta', 'Терракота')]),
  ]),
];

export const BLOCK_FACT_IDS = ['SK'];
export const BLOCK_FACTS = { SK: facts };

export function factLine(line, lang) {
  if (!line) return '';
  return line[lang] || line.en || line.ka || '';
}
