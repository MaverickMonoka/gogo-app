// Keep the existing SQL and Worker handlers; translate only the database interface.
export function tursoBinding(client) {
  return {
    prepare(sql) {
      const statement = (args) => ({
        async all() {
          const result = await client.execute({ sql, args });
          return { success: true, results: result.rows.map(row => ({ ...row })) };
        },
        async first() {
          const { rows } = await client.execute({ sql, args });
          return rows[0] ? { ...rows[0] } : null;
        }
      });
      return { ...statement([]), bind: (...args) => statement(args) };
    }
  };
}
