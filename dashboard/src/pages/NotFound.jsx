import { Link } from 'react-router';
import { motion } from 'motion/react';
import { Page } from '../components/Layout.jsx';
import { Button, MaskText } from '../components/ui.jsx';

export default function NotFound() {
  return (
    <Page className="mx-auto max-w-5xl px-6 py-24">
      <p className="label mb-5 text-muted">Erro 404</p>
      <MaskText lines={['Canal', 'não encontrado.']} className="display text-6xl sm:text-8xl" lineClassName={(i) => (i === 0 ? 'text-brand' : '')} />
      <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 }} className="mt-6 text-soft">
        Essa página foi apagada — ou nunca existiu.
      </motion.p>
      <Button as={Link} to="/" className="mt-8">
        Voltar ao início
      </Button>
    </Page>
  );
}
