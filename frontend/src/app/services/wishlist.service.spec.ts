import { TestBed } from '@angular/core/testing';
import { PlaceSummary } from '../models/place';
import { WishlistService } from './wishlist.service';

function sample(id = 'osm:N:1'): PlaceSummary {
  return {
    id,
    name: 'Високий замок',
    category: 'замок',
    rating: 4.6,
    address: 'Львів',
    lat: 49.84,
    lon: 24.03,
    photo: null,
    distance: null,
  };
}

describe('WishlistService', () => {
  let service: WishlistService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    service = TestBed.inject(WishlistService);
  });

  afterEach(() => localStorage.clear());

  it('adds a place and keeps it after reload from storage', () => {
    service.add(sample());
    expect(service.count()).toBe(1);
    expect(service.has('osm:N:1')).toBeTrue();

    const reloaded = new WishlistService();
    expect(reloaded.items()[0].name).toBe('Високий замок');
  });

  it('does not duplicate the same place', () => {
    service.add(sample());
    service.add(sample());
    expect(service.count()).toBe(1);
  });

  it('removes a saved place', () => {
    service.add(sample());
    service.remove('osm:N:1');
    expect(service.count()).toBe(0);
    expect(JSON.parse(localStorage.getItem('mandry.wishlist') ?? '[]')).toEqual([]);
  });
});
