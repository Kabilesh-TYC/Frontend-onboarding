import pyservices from "../../../pyservices/client";

/** Query string values of a list request (filters, paging, sorting); undefined ones are left out. */
export type ListParams = Record<string, string | number | boolean | undefined>;

/** GET a PyServices URL and return the response body: the `queryFn` of every query in this folder. */
export const getData = <T>(url: string, params?: ListParams): Promise<T> =>
  pyservices.get<T>(url, { params }).then((response) => response.data);
