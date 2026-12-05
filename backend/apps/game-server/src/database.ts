import sql from 'msnodesqlv8'

export const localConnection = 'Driver={ODBC Driver 17 for SQL Server};Server=.;Database=CaroOmni;Trusted_Connection=Yes;'
type Parameter = string | number | Date
export type Query = <T = never>(statement: string, ...params: Parameter[]) => Promise<T[]>

export class Database {
  constructor(private readonly url: string) {}

  readonly query: Query = async <T>(statement: string, ...params: Parameter[]) => {
    const result = await sql.promises.query(this.url, statement, params)
    return (result.first ?? []) as T[]
  }

  async transaction<T>(work: (query: Query) => Promise<T>): Promise<T> {
    const conn = await sql.promises.open(this.url)
    try {
      await conn.promises.beginTransaction()
      try {
        const query: Query = async <R>(statement: string, ...params: Parameter[]) => {
          const result = await conn.promises.query(statement, params)
          return (result.first ?? []) as R[]
        }
        const result = await work(query)
        await conn.promises.commit()
        return result
      } catch (error) {
        await conn.promises.rollback()
        throw error
      }
    } finally { await conn.promises.close() }
  }
}
