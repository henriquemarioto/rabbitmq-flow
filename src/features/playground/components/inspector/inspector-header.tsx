import styles from './inspector.module.css';

export function InspectorHeader({ kind, name, color }: { kind: string; name: string; color: string }) {
  return (
    <>
      <span className={styles.kind} style={{ background: color }}>
        {kind}
      </span>
      <h2 className={styles.name}>{name}</h2>
    </>
  );
}
