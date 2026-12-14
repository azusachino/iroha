<script lang="ts">
  // The "View chart data" exact-values table under a BarChart. Split from
  // BarChart.svelte by responsibility: the chart renders the plot, this
  // renders the accessible fallback table, and neither file carries the
  // other's size budget.
  let {
    caption,
    columns,
    rows,
  }: {
    caption: string;
    columns: string[];
    rows: { label: string; cells: string[] }[];
  } = $props();
</script>

<details class="chart-data">
  <summary>View chart data</summary>
  <div class="table-wrap">
    <table>
      <caption>{caption}</caption>
      <thead>
        <tr>
          {#each columns as column, columnIndex (columnIndex)}
            <th scope="col">{column}</th>
          {/each}
        </tr>
      </thead>
      <tbody>
        <!-- Rows are keyed by position, not by their category label: the
             label is caller data (MediaDetail labels progress events by
             day), so two rows can legitimately share one and a keyed each
             throws Svelte's each_key_duplicate at mount. -->
        {#each rows as row, index}
          <tr>
            <th scope="row">{row.label}</th>
            {#each row.cells as cell, cellIndex (cellIndex)}<td>{cell}</td>{/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
</details>

<style>
  .chart-data {
    margin-top: 0.5rem;
    color: var(--text-muted);
    font-size: var(--type-label);
  }

  .chart-data summary {
    width: fit-content;
    cursor: pointer;
  }

  /* A size container, so the table can trade its comfortable minimum width
     for wrapping exactly when the wrap is too narrow to hold it. Without
     this, a phone-width card clips the value column behind a scroll the
     reader has no reason to suspect exists. */
  .table-wrap {
    margin-top: 0.5rem;
    overflow-x: auto;
    container-type: inline-size;
  }

  table {
    width: 100%;
    min-width: 24rem;
    border-collapse: collapse;
    color: var(--text);
    font-variant-numeric: tabular-nums;
  }

  th,
  td {
    padding: 0.35rem 0.5rem;
    border-bottom: 1px solid var(--border);
    text-align: right;
  }

  th:first-child,
  td:first-child {
    text-align: left;
  }

  thead th {
    color: var(--text-muted);
    font-weight: 650;
  }

  @container (max-width: 24rem) {
    table {
      min-width: 0;
    }
  }
</style>
