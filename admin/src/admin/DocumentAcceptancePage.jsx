import {PageHeading} from './AdminPresentation.jsx';
import {column,DirectoryPanel} from './DirectoryPanel.jsx';
import {listDocumentAcceptances} from '../services/api.js';
import {date} from '../utils/format.js';

const columns=[column('document_title','Document'),column('document_version','Accepted version'),
  column('user_id','Founder'),column('accepted_at','Accepted',date)];

export function DocumentAcceptancePage(){
  return <><PageHeading eyebrow="OPERATIONS & GOVERNANCE" title="Document acceptance"
    description="Review the document and version each Founder accepted."/>
    <DirectoryPanel title="Acceptance records" columns={columns} load={listDocumentAcceptances}/></>;
}
