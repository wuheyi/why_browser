import assert from 'node:assert/strict';
import test from 'node:test';

import {
  extractCtripTicketPrice,
  parseCtrip
} from '../dist/browser-cli/commands/flight/parsers.js';

function ctripRow({
  airline = '厦门航空',
  flightNo = 'MF8321',
  depart = '07:00',
  arrive = '10:05',
  fare = 2830,
  tagsHtml = ''
} = {}) {
  return `
    <div class="flight-item domestic">
      <div class="flight-airline">
        <span id="airlineName${flightNo}_0">${airline}</span>
        <span class="plane-No">${flightNo}</span>
      </div>
      <div class="flight-detail">
        <div class="time">${depart}</div>
        <div class="time">${arrive}</div>
      </div>
      <div class="flight-operate">
        <div class="flight-price domestic-flight-price">
          <div class="price over-size">
            <span class="price" id="travelPackage_price_undefined"><dfn>¥</dfn>${fare}</span>
            <span class="qi">起</span>
          </div>
        </div>
      </div>
      <div class="flight-tags">${tagsHtml}</div>
    </div>
  `;
}

test('parseCtrip uses the main fare instead of a later discount badge', () => {
  const [flight] = parseCtrip(ctripRow({
    tagsHtml: '<span class="post-prefix">已减¥200</span><span>赠蜈支洲岛立减券</span>'
  }));

  assert.equal(flight.flight_no, 'MF8321');
  assert.equal(flight.price_tax_included, 2830);
});

test('parseCtrip keeps normal low fares when discount badges are nearby', () => {
  const [flight] = parseCtrip(ctripRow({
    airline: '长龙航空',
    flightNo: 'GJ8095',
    depart: '06:00',
    arrive: '08:50',
    fare: 697,
    tagsHtml: '<span class="post-prefix">已减¥3</span>'
  }));

  assert.equal(flight.flight_no, 'GJ8095');
  assert.equal(flight.price_tax_included, 697);
});

test('extractCtripTicketPrice filters discount amounts in fallback parsing', () => {
  const segment = `
    <div class="flight-item domestic">
      <span class="plane-No">TV2367</span>
      <div class="time">11:10</div><div class="time">14:15</div>
      <div class="fare"><dfn>¥</dfn>1100</div>
      <span>订立减¥40</span>
    </div>
  `;

  assert.equal(extractCtripTicketPrice(segment), 1100);
});
