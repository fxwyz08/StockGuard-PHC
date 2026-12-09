import { motion } from "framer-motion";
import { Globe2 } from "lucide-react";
import NetworkScene from "../NetworkScene";
import type { NetworkEdge, PHCNode } from "../../lib/types";

interface Props {
  nodes: PHCNode[];
  edges: NetworkEdge[];
  hotEdges: Set<string>;
}

/** Live 3D supply-network strip — arcs turn crimson when transfers are active. */
export default function NetworkTopology({ nodes, edges, hotEdges }: Props) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.2 }}
      className="card relative h-[280px] overflow-hidden"
    >
      <div className="absolute left-5 top-4 z-10">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-ink">
          <Globe2 className="h-4 w-4 text-crimson" /> Live Network Topology
        </h2>
        <p className="mt-1 text-xs text-muted">
          Branch colors = PHC identity · crimson sparks = active transfers · hover a clinic card to highlight its orbit
        </p>
      </div>
      <div className="absolute inset-0">
        {nodes.length > 0 ? (
          <NetworkScene nodes={nodes} edges={edges} hotEdges={hotEdges} className="h-full w-full" />
        ) : (
          <div className="grid h-full place-items-center text-sm text-muted">
            Waiting for network data…
          </div>
        )}
      </div>
    </motion.section>
  );
}
