import './styles.css';
import { boot, showError } from './app';

void boot().catch(showError);
