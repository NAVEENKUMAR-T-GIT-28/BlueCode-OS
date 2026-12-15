import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/inter/800.css';
import '@fontsource/inter/900.css';
import './globals.css';
import {AuthProvider} from '../features/auth/AuthProvider.jsx';
export const metadata = { title: 'BlueCode OS', description: 'Founder workspace — passive development' };
export default function RootLayout({ children }) {
  return <html lang="en"><body><AuthProvider>{children}</AuthProvider></body></html>;
}
