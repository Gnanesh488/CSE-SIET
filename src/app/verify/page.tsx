import { getStore } from "@/server/auth/runtime";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Verify a sample document · SIET",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default async function Verify({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
  const id = (await searchParams).id;
  const record = typeof id === "string" ? (await getStore())?.verifyDocument(id) : null;
  return (
    <main
      style={{
        maxWidth: 560,
        margin: "10vh auto",
        padding: "2rem",
        borderTop: "6px solid var(--navy)",
      }}
    >
      <small>SIET · COMPUTER SCIENCE AND ENGINEERING</small>
      <h1>Document verification</h1>
      {record ? (
        <>
          <h2>{record.status}</h2>
          <p>{record.number}</p>
          <p>
            {record.type} · {record.date}
          </p>
        </>
      ) : id ? (
        <p>No matching sample was found in this installation.</p>
      ) : null}
      <form>
        <label>
          Verification ID
          <input
            required
            name="id"
            maxLength={36}
            style={{ width: "100%", padding: 12, marginBlock: 12 }}
          />
        </label>
        <button style={{ padding: 10 }}>Check ID</button>
      </form>
      <p>
        This development register confirms only the status of a sample ID. It
        cannot authenticate a document’s contents.
      </p>
    </main>
  );
}
