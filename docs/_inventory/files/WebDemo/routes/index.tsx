
import { createFileRoute } from "@tanstack/react-router"; import { CyberSkateGame } from "@/components/cyber-skate";   export const Route = createFileRoute("/")({ component: Home });   function Home() {   return <CyberSkateGame />; }  
