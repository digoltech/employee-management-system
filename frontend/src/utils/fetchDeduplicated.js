const inFlightGetRequests = new Map();

/** Shares concurrent GET requests with the same URL and headers. */
const fetchDeduplicated = (input, options = {}) => {
  const method = (options.method || 'GET').toUpperCase();
  if (method !== 'GET' || options.signal) return fetch(input, options);

  const headers = [...new window.Headers(options.headers).entries()].sort(([left], [right]) =>
    left.localeCompare(right)
  );
  const key = JSON.stringify([
    String(input),
    method,
    headers,
    options.credentials || 'same-origin',
  ]);
  const existingRequest = inFlightGetRequests.get(key);
  if (existingRequest) return existingRequest.then(response => response.clone());

  const request = fetch(input, options).finally(() => inFlightGetRequests.delete(key));
  inFlightGetRequests.set(key, request);
  return request.then(response => response.clone());
};

export default fetchDeduplicated;
