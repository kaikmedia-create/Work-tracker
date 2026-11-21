/** Test fixtures follow the current wire/cache contract; production code is not mocked away. */
export function requestLayer(options) {
  const query = new URLSearchParams(options.body).get('data') || '';
  if (query.includes('node[natural=tree]')) return 'trees';
  if (query.includes('nwr[historic]')) return 'pois';
  if (query.includes('way[building]')) return 'geometry';
  if (query.includes('relation[')) return 'relations';
  throw new Error('Unknown Overpass query in test fixture: ' + query);
}

export function cacheKey(bounds, layer) {
  const version = ['pois', 'trees'].includes(layer) ? 'osm13' : 'osm12';
  return version + ':' + layer + ':' + bounds.map(value => value.toFixed(6)).join(',');
}
