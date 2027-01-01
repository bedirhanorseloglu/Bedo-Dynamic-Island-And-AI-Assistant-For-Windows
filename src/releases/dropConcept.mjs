export const dropConcept = {
  version: 'concept',
  previewLabel: 'DropShare',
  highlights: [{
    id: 'drop-receive', preset: 'drop-receive',
    title: {tr: 'WhatsApp’tan dosya al', en: 'Receive a WhatsApp file'},
    subtitle: {
      tr: 'WhatsApp’tan bilgisayarına indirdiğin PDF’i seç. DropShare’e eklediğinde dosyan paylaşmaya hazır.',
      en: 'Choose a PDF you downloaded from WhatsApp on your PC. Add it to DropShare to share it again.'
    },
    howTo: {
      tr: ['WhatsApp Desktop’ta dosyayı bilgisayarına indir.', 'DropShare’de Al seçeneğini aç ve dosyayı seç.', 'DropShare’e ekle. Önizleme yalnızca örnek dosyalar kullanır.'],
      en: ['Download the file in WhatsApp Desktop.', 'Choose Receive in DropShare and select the file.', 'Add it to DropShare. This preview uses sample files only.']
    }
  }, {
    id: 'drop-whatsapp', preset: 'drop-whatsapp',
    title: {tr: 'WhatsApp ile paylaş', en: 'Share with WhatsApp'},
    subtitle: {
      tr: 'Dosyanın yanındaki WhatsApp simgesinden alıcıyı seç. Eki kontrol et ve gönderimi WhatsApp’ta tamamla.',
      en: 'Choose a recipient from the WhatsApp icon beside the file. Review the attachment and send it in WhatsApp.'
    },
    howTo: {
      tr: ['Dosyayı DropShare’e bırak.', 'WhatsApp simgesine dokun ve kişiyi seç.', 'Dosya ve alıcıyı kontrol et. Bu önizlemede hiçbir şey gönderilmez.'],
      en: ['Drop a file into DropShare.', 'Select the WhatsApp icon and choose a contact.', 'Review the file and recipient. Nothing is sent in this preview.']
    }
  }]
};
