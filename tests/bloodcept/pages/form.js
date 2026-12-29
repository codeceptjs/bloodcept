const { I } = inject()

export default {
  fields: { name: '#name', list: '#list' },
  async add(name) {
    I.fillField(this.fields.name, name)
    I.click('Add')
    I.see(name, this.fields.list)
  },
}
